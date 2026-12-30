import { useMemo, useState } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  placeSelection,
  repeatNotes,
  type Selection,
  trimEnd,
  trimStart,
} from '../arrange/arrangeTrack';
import {
  addFade,
  type FadeKind,
  getClipsSpan,
  getTrackFadeSpan,
  hasFade,
  placeCurves,
  removeFade,
  repeatCurves,
  trimCurves,
} from '../arrange/curves';
import { type TrackWidth } from '../arrange/noteSelection';
import {
  findBeatIndex,
  findNearestBeat,
  getBeatLength,
  getPeriod,
} from '../arrange/songBeats';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import { type Clip, getClips } from '../tracks/clips';
import { type Curves } from '../tracks/curves';

/** Off the beat, ‹ and › move by this much. */
export const FINE_STEP_S = 0.1;

/** What is left out stays. `null` is as recorded, or without fades. */
export type TrackEdit = { clips?: Clip[] | null; curves?: Curves | null };

type TrackArrangingOptions = {
  part: Part;
  /** Its fades. */
  curves: Curves | null;
  selection: Selection;
  /** What is selected, as it is heard. */
  span: Span;
  width: TrackWidth;
  /** If the selection was counted in beats, how long they are. */
  counted: Span | null;
  beats: readonly number[];
  isOnBeat: boolean;
  /** Stores it. The selection is then `shift` later than it was. */
  onEdit: (edit: TrackEdit, shift: number, selection: Selection) => void;
  onSeekTo: (time: number) => void;
};

/** What is about to be moved or copied. It stays while the beam moves on. */
type Placing = {
  isCopy: boolean;
  selection: Selection;
  span: Span;
  width: TrackWidth;
  clips: readonly Clip[];
};

/** Repeats, places, trims and fades what is selected in a track. */
export function useTrackArranging({
  part,
  curves,
  selection,
  span,
  width,
  counted,
  beats,
  isOnBeat,
  onEdit,
  onSeekTo,
}: TrackArrangingOptions) {
  const playback = usePlaybackService();
  const [asked, setAsked] = useState<Placing | null>(null);
  // An undo takes away what was to be placed.
  const placing = asked?.clips === part.clips ? asked : null;
  const timing = getTiming(getBeatLength(beats, span.start), isOnBeat);

  const placeStart = placing?.span.start ?? 0;
  const shift = usePlaybackPosition((time) => {
    if (!placing) return 0;
    const target = isOnBeat ? beats[findBeatIndex(beats, time)] : time;
    // It keeps its place within the beat.
    const anchor = isOnBeat ? findNearestBeat(beats, placeStart)! : placeStart;
    return Math.max(target - anchor, -placeStart);
  });

  const getRepeatPeriod = () => {
    const { start, end } = counted ?? span;
    const isExact = counted !== null || !isOnBeat;
    const stepBeats = width === 'note' ? 0.5 : 1;
    const length = isExact
      ? end - start
      : getPeriod(beats, start, end - start, stepBeats);
    return { start, length };
  };

  const repeat = () => {
    const period = getRepeatPeriod();
    const clips = repeatNotes(part, selection, period, 1, timing);
    // On to the copy, so that the next tap adds one more.
    const { start, length } = period;
    const repeated = { start, end: start + length };
    onEdit(
      { clips, curves: repeatCurves(curves, repeated, length, 1) },
      length,
      selection,
    );
  };

  const place = () => {
    if (!placing) return;
    const { isCopy, selection } = placing;
    const isAdded = placing.width === 'note';
    const options = { shift, isCopy, isAdded };
    const clips = placeSelection(part, selection, options, timing);
    setAsked(null);
    const placed = placeCurves(curves, placing.span, options);
    onEdit({ clips, curves: placed }, shift, selection);
  };

  const getTimeHere = () => {
    const { transportTime: time } = playback;
    return isOnBeat ? findNearestBeat(beats, time)! : time;
  };

  const setting = width === 'all' ? 'volume' : 'partVolume';
  const fadeSpan = useMemo(
    () => getTrackFadeSpan(part, span, timing),
    // New objects with each render, but the same times.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [part.clips, part.notes, span.start, span.end, timing.beat, timing.snap],
  );
  const isFaded = (kind: FadeKind) => hasFade(curves, setting, fadeSpan, kind);
  const toggleFade = (kind: FadeKind) => {
    const change = isFaded(kind) ? removeFade : addFade;
    onEdit({ curves: change(curves, setting, fadeSpan, kind) }, 0, selection);
  };

  const trim = (clips: Clip[] | null) => {
    const { duration, homeShift: startTime } = part.recording;
    const after = getClips({ startTime, duration, clips: clips ?? undefined });
    const isAny = part.clips.length > 0 && after.length > 0;
    const trimmed = isAny
      ? trimCurves(curves, getClipsSpan(part.clips), getClipsSpan(after))
      : curves;
    onEdit({ clips, curves: trimmed }, 0, selection);
  };

  return {
    placing: placing && {
      isCopy: placing.isCopy,
      span: { start: placeStart + shift, end: placing.span.end + shift },
    },
    startPlacing: (isCopy: boolean) =>
      setAsked({ isCopy, selection, span, width, clips: part.clips }),
    cancelPlacing: () => setAsked(null),
    place,
    /** To the beat before or after, while something is to be placed. */
    stepPlace: (direction: -1 | 1) => {
      const { transportTime: time } = playback;
      const index = findBeatIndex(beats, time) + direction;
      const target = isOnBeat ? beats[index] : time + direction * FINE_STEP_S;
      if (target === undefined) return;
      playback.pause();
      onSeekTo(Math.max(0, target));
    },
    repeat,
    isFadedIn: isFaded('in'),
    isFadedOut: isFaded('out'),
    toggleFade,
    startHere: () => trim(trimStart(part, getTimeHere(), timing)),
    endHere: () => trim(trimEnd(part, getTimeHere(), timing)),
  };
}
