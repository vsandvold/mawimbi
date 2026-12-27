import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  type ArrangedClips,
  copyTime,
  moveTime,
  removeTime,
  repeatTime,
} from '../arrange/arrangeSong';
import {
  fadeParts,
  type FadeKind,
  isFaded,
  unfadeParts,
} from '../arrange/fades';
import { placeNotes } from '../arrange/placedNotes';
import {
  findBeatIndex,
  getBeatLength,
  getBeatSpan,
} from '../arrange/songBeats';
import { useAudioService } from '../audio/useAudioService';
import { getEvents } from '../notes/getEvents';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import {
  type EditCommand,
  SET_TRACK_CLIPS,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { getClips } from '../tracks/clips';
import { type Track } from '../tracks/types';
import useMessage from '../../shared/message';
import { type SelectedNotes, setSelectedNotes } from './selectedNotes';
import { useAudition } from './useAudition';
import { useIsHeard } from './useIsHeard';
import { FINE_STEP_S } from './useTrackArranging';

const LEAD_IN_BEATS = 2;
/** Enough to hear how it goes on after a cut. */
const AFTER_CUT_BEATS = 4;
const MAX_AUDITION_BEATS = 16;
const MESSAGE_KEY = 'edit-song';

type SongEditingOptions = {
  tracks: Track[];
  beats: readonly number[];
  isOnBeat: boolean;
  /** Of the part, in beats. */
  length: number;
  /** What is about to be moved or copied, if anything is. */
  placing: SongPlacing | null;
  onPlacingChange: (placing: SongPlacing | null) => void;
  onSeekTo: (time: number) => void;
};

export type SongPlacing = Span & { isCopy: boolean; tracks: Track[] };

/** What the edit sheet does to all tracks at once (spec 013, goals 6 to 9). */
export function useSongEditing({
  tracks,
  beats,
  isOnBeat,
  length,
  placing: asked,
  onPlacingChange,
  onSeekTo,
}: SongEditingOptions) {
  const playback = usePlaybackService();
  const edit = useProjectEdit();
  const message = useMessage();
  const getParts = useParts();
  const { isAuditioning, audition } = useAudition(onSeekTo);
  // An edit or an undo takes away what was to be placed.
  const placing =
    asked && isSameArrangement(asked.tracks, tracks) ? asked : null;

  // While a cut is played, the beam moves, but not what is selected.
  const restRef = useRef(playback.transportTime);
  const start = usePlaybackPosition((time) => {
    const at = isAuditioning ? restRef.current : time;
    if (isOnBeat) return getBeatSpan(beats, at, 1).start;
    // Exact only at rest, or everything would be drawn anew for each frame.
    return playback.isPlaying ? Math.floor(at / FINE_STEP_S) * FINE_STEP_S : at;
  });
  const { totalTime } = playback;
  const beat = getBeatLength(beats, start);
  const part = useMemo(() => {
    if (isOnBeat) return getBeatSpan(beats, start, length);
    const end = Math.min(totalTime, start + length * beat);
    return { start, end, count: (end - start) / beat };
  }, [beats, isOnBeat, start, length, beat, totalTime]);
  const timing = getTiming(beat, isOnBeat);

  const listen = (span: Span, landing: number) => {
    restRef.current = landing;
    audition({
      aloneTrackId: null,
      from: Math.max(0, span.start - LEAD_IN_BEATS * beat),
      to: span.end,
      landing,
    });
  };

  // Every edit is heard where it was made, and so is its undo.
  const isHeard = useIsHeard(tracks);
  const cutRef = useRef<number | null>(null);
  const knownRef = useRef(tracks);
  const listenRef = useRef(listen);
  listenRef.current = listen;
  useEffect(() => {
    if (!isHeard) return;
    const isSame = isSameArrangement(knownRef.current, tracks);
    knownRef.current = tracks;
    if (isSame) return;
    const cut = cutRef.current ?? start;
    cutRef.current = null;
    const end = cut + AFTER_CUT_BEATS * beat;
    listenRef.current({ start: cut, end }, cut);
  }, [tracks, isHeard, start, beat]);

  useSelectedPart(placing ? toPlaced(placing, start) : part);

  /** `cut` is where one hears best what it did. */
  const apply = (arrange: (parts: Part[]) => ArrangedClips, cut: number) => {
    const isLoading = tracks.some(({ duration }) => duration === undefined);
    if (isLoading) {
      message('The tracks are still loading', {
        type: 'info',
        key: MESSAGE_KEY,
      });
      return;
    }
    const arranged = arrange(getParts(tracks));
    const commands = tracks.map(({ trackId }, i): EditCommand => [
      SET_TRACK_CLIPS,
      { trackId, clips: arranged[i] },
    ]);
    cutRef.current = cut;
    const result = edit(commands);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
    if (!result.ok || !result.changed) cutRef.current = null;
  };

  const { end } = part;

  const remove = () => {
    // Nothing worth keeping is before the first beat.
    const isFirst = isOnBeat && start === beats[0];
    const span = { start: isFirst ? 0 : start, end };
    apply((parts) => removeTime(parts, span, timing), span.start);
  };

  const place = () => {
    if (!placing) return;
    const { isCopy } = placing;
    const seconds = placing.end - placing.start;
    onPlacingChange(null);
    if (isCopy) {
      apply((parts) => copyTime(parts, placing, start, timing), start);
      return;
    }
    if (start >= placing.start && start <= placing.end) {
      message('It is there already', { type: 'info', key: MESSAGE_KEY });
      return;
    }
    const begin = start > placing.start ? start - seconds : start;
    apply((parts) => moveTime(parts, placing, start, timing), begin);
  };

  const step = (direction: -1 | 1) => {
    const target = isOnBeat
      ? beats[findBeatIndex(beats, start) + direction]
      : Math.max(0, start + direction * FINE_STEP_S);
    if (target === undefined) return;
    playback.pause();
    onSeekTo(target);
  };

  // Not read at the moment of an edit, but on every beat that passes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo(() => getParts(tracks), [tracks]);

  const toggleFade = (kind: FadeKind) =>
    apply(
      (parts) =>
        isFaded(parts, part, kind, timing)
          ? unfadeParts(parts, part, kind, timing)
          : fadeParts(parts, part, kind, timing),
      kind === 'in' ? start : Math.max(start, end - AFTER_CUT_BEATS * beat),
    );

  return {
    part,
    beat,
    placing,
    placeTime: start,
    isRendering: !isHeard,
    step,
    canStep: (direction: -1 | 1) =>
      isOnBeat
        ? isPartStart(beats, findBeatIndex(beats, start) + direction)
        : direction === 1
          ? start < totalTime
          : start > 0,
    listen: () => {
      const longest = start + MAX_AUDITION_BEATS * beat;
      listen({ start, end: Math.min(end, longest) }, start);
    },
    remove,
    repeat: () => apply((parts) => repeatTime(parts, part, 1, timing), end),
    startPlacing: (isCopy: boolean) =>
      onPlacingChange({ start, end, isCopy, tracks }),
    cancelPlacing: () => onPlacingChange(null),
    place,
    isFadedIn: isFaded(parts, part, 'in', timing),
    isFadedOut: isFaded(parts, part, 'out', timing),
    toggleFade,
  };
}

/** Reads the notes of all tracks at the moment of an edit. */
function useParts(): (tracks: Track[]) => Part[] {
  const { trackAnalysis } = useAudioService();
  return (tracks) =>
    tracks.map((track) => {
      const { startTime: homeShift, duration = 0 } = track;
      const clips = getClips(track);
      // Without notes, it is cut on the beat.
      const events = getEvents(track, trackAnalysis.get(track.trackId)) ?? [];
      return {
        clips,
        notes: placeNotes(events, clips, duration, homeShift),
        recording: { duration, homeShift },
      };
    });
}

/** Tells the song strip. */
function useSelectedPart({ start, end }: Span): void {
  useLayoutEffect(() => {
    const selected: SelectedNotes = {
      trackId: null,
      start,
      end,
      isLit: false,
      silent: null,
    };
    setSelectedNotes(selected);
  }, [start, end]);
  useLayoutEffect(() => () => setSelectedNotes(null), []);
}

function toPlaced({ start, end }: Span, at: number): Span {
  return { start: at, end: at + end - start };
}

function isPartStart(beats: readonly number[], index: number): boolean {
  // The last beat is where the song ends.
  return index >= 0 && index < beats.length - 1;
}

function isSameArrangement(a: Track[], b: Track[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      ({ trackId, clips }, i) =>
        trackId === b[i].trackId && clips === b[i].clips,
    )
  );
}
