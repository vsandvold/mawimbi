import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  type ArrangedClips,
  changeSongEffect,
  changeSongGain,
  copyTime,
  getSongEffect,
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
import { getPart } from '../arrange/getPart';
import {
  type BeatSpan,
  getBeatLength,
  getBeatPosition,
  getBeatSpan,
} from '../arrange/songBeats';
import { useAudioService } from '../audio/useAudioService';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import {
  type EditCommand,
  SET_TRACK_CLIPS,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import {
  type Clip,
  type ClipEffectId,
  getClipEnd,
  getClips,
} from '../tracks/clips';
import { type Track } from '../tracks/types';
import useMessage from '../../shared/message';
import { keepSelection } from '../selection/keptSelection';
import {
  chooseExtent,
  chooseMixExtent,
  findNearestPart,
  findPartAt,
  getMixSections,
  getMixViews,
  getRest,
  getSecondsToShow,
  type Grid,
  SECTION_BEATS,
  withSettled,
} from '../selection/parts';
import { getSettledHistory, isChosenFor } from '../selection/extent';
import { useExtent } from '../selection/useExtent';
import { usePartFinder } from '../selection/usePartFinder';
import {
  type SelectedNotes,
  setSelectedNotes,
} from '../selection/selectedNotes';
import { type MovedByHand } from './MovedByHand';
import {
  FINE_MOVE_S,
  getScale,
  limitTo,
  type PartValues,
  toTimeSteps,
} from './partChanges';
import { useIsHeard } from './useIsHeard';
import { type Outcome, usePartChanges } from './usePartChanges';
import { useListening, usePartPlayback } from './usePartPlayback';
import { FINE_STEP_S } from './useTrackArranging';

const LEAD_IN_BEATS = 2;
/** Enough to hear how it goes on after a cut. */
const AFTER_CUT_BEATS = 4;
const MAX_AUDITION_BEATS = 16;
const MESSAGE_KEY = 'edit-song';
const ROUNDING = 1e-6;
/** What `MovedByHand` knows a section of all tracks by. */
const MIX = 'mix';

/** Where an edit is heard, and what is selected afterwards. */
type Cut = { hear: number; show: number };

const at = (time: number): Cut => ({ hear: time, show: time });

type SongEditingOptions = {
  tracks: Track[];
  beats: readonly number[];
  isOnBeat: boolean;
  movedByHand: MovedByHand;
  /** Whether a finger can hold it, as in Edit. */
  isHoldable: boolean;
  /** What is about to be moved or copied, if anything is. */
  placing: SongPlacing | null;
  onPlacingChange: (placing: SongPlacing | null) => void;
  onGoTo: (time: number) => void;
};

export type SongPlacing = Span & { isCopy: boolean; tracks: Track[] };

/** What the edit sheet does to all tracks at once (spec 013, goals 6 to 9). */
export function useSongEditing({
  tracks,
  beats,
  isOnBeat,
  movedByHand,
  isHoldable,
  placing: asked,
  onPlacingChange,
  onGoTo,
}: SongEditingOptions) {
  const playback = usePlaybackService();
  const edit = useProjectEdit();
  const message = useMessage();
  const getParts = useParts();
  const listening = useListening(onGoTo);
  const { isAuditioning, isLooping, audition, cancel } = listening;
  const { extent, sectionShift, setExtent, shiftSections } = useExtent();
  const isAll = extent.width === 'all';
  // An edit or an undo takes away what was to be placed.
  const placing =
    asked && isSameArrangement(asked.tracks, tracks) ? asked : null;

  const grid = useMemo<Grid>(
    () => ({
      beats,
      shift: isOnBeat ? Math.round(sectionShift) : sectionShift,
    }),
    [beats, isOnBeat, sectionShift],
  );
  const parts = useMemo<BeatSpan[]>(() => {
    if (!isAll) return getMixSections(grid, extent.beats);
    const [start, end] = [beats[0], beats.at(-1)!];
    return [{ start, end, count: beats.length - 1 }];
  }, [isAll, grid, beats, extent]);

  // While a cut or a part is played, the beam moves, but not what is selected.
  const restRef = useRef(playback.transportTime);
  const index = usePlaybackPosition((time) =>
    parts.indexOf(
      findPartAt(parts, isAuditioning || isLooping ? restRef.current : time)!,
    ),
  );
  const part = parts[index];
  const { start, end } = part;
  const isEmpty = end <= start;
  const all = { start: 0, end: playback.totalTime };
  // Exact only at rest, or everything would be drawn anew for each frame.
  const placeTime = usePlaybackPosition((time) => {
    if (!placing) return 0;
    if (isOnBeat) return getBeatSpan(beats, time, 1).start;
    return playback.isPlaying
      ? Math.floor(time / FINE_STEP_S) * FINE_STEP_S
      : time;
  });
  const beat = getBeatLength(beats, start);
  const timing = getTiming(beat, isOnBeat);

  const getRestingTime = () =>
    isAuditioning ? restRef.current : playback.transportTime;

  /** Without `rest`, the beam goes back to where it was. */
  const listen = (span: Span, rest: number | null) => {
    const landing = rest ?? getRestingTime();
    restRef.current = landing;
    audition({
      aloneTrackId: null,
      from: Math.max(0, span.start - LEAD_IN_BEATS * beat),
      to: span.end,
      landing,
    });
  };

  /** What is changed of the whole mix, or in a loop, is heard anyway. */
  const isPlayedThrough = () =>
    isLooping || (isAll && playback.isPlaying && !isAuditioning);

  // Every edit is heard where it was made, and so is its undo.
  const isHeard = useIsHeard(tracks);
  const cutRef = useRef<Cut | null>(null);
  const knownRef = useRef(tracks);
  const listenRef = useRef(listen);
  listenRef.current = (span, rest) => {
    if (!isPlayedThrough()) listen(span, rest);
  };
  useEffect(() => {
    if (!isHeard) return;
    const isSame = isSameArrangement(knownRef.current, tracks);
    knownRef.current = tracks;
    if (isSame) return;
    const { hear, show } = cutRef.current ?? { hear: start, show: start };
    cutRef.current = null;
    const end = hear + AFTER_CUT_BEATS * beat;
    const shown = isAll ? null : findPartAt(parts, show);
    // What repeats is then the part where it was moved to.
    if (isLooping && shown) restRef.current = getRest(shown);
    listenRef.current({ start: hear, end }, shown && getRest(shown));
  }, [tracks, isHeard, start, beat, parts, isAll, isLooping]);

  const kept = placing ?? part;
  useLayoutEffect(
    () => keepSelection({ kind: 'song', start: kept.start, end: kept.end }),
    [kept.start, kept.end],
  );

  const isLoading = tracks.some(({ duration }) => duration === undefined);

  /** `cut` is where one hears best what it did, and then sees it. */
  const apply = (arrange: (parts: Part[]) => ArrangedClips, cut: Cut) => {
    if (isLoading) {
      message('The tracks are still loading', {
        type: 'info',
        key: MESSAGE_KEY,
      });
      return;
    }
    store(arrange(getParts(tracks)), cut);
  };

  const store = (arranged: ArrangedClips, cut: Cut) => {
    const commands = tracks.map(({ trackId }, i): EditCommand => [
      SET_TRACK_CLIPS,
      { trackId, clips: arranged[i] },
    ]);
    cutRef.current = cut;
    const result = edit(commands);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
    if (!result.ok || !result.changed) cutRef.current = null;
  };

  const remove = () => {
    // Nothing worth keeping is before the first beat.
    const isFirst = isOnBeat && start === beats[0];
    const span = { start: isFirst ? 0 : start, end };
    apply((parts) => removeTime(parts, span, timing), at(span.start));
  };

  /** So that what was placed there is a part again. */
  const beginSectionAt = (time: number) =>
    shiftSections(getBeatPosition(beats, time));

  const place = () => {
    if (!placing) return;
    const { isCopy } = placing;
    const seconds = placing.end - placing.start;
    onPlacingChange(null);
    if (isCopy) {
      beginSectionAt(placeTime);
      apply(
        (parts) => copyTime(parts, placing, placeTime, timing),
        at(placeTime),
      );
      return;
    }
    if (placeTime >= placing.start && placeTime <= placing.end) {
      message('It is there already', { type: 'info', key: MESSAGE_KEY });
      return;
    }
    const isLater = placeTime > placing.start;
    const begin = isLater ? placeTime - seconds : placeTime;
    beginSectionAt(begin);
    apply((parts) => moveTime(parts, placing, placeTime, timing), at(begin));
  };

  const stepPlace = (direction: -1 | 1) => {
    playback.pause();
    const position = getBeatPosition(beats, placeTime) + direction;
    const target = isOnBeat
      ? beats[Math.round(position)]
      : Math.max(0, placeTime + direction * FINE_STEP_S);
    if (target !== undefined) onGoTo(target);
  };

  /** Where the section begins a step earlier or later, counted in beats. */
  const findBegin = (direction: -1 | 1): number | null => {
    if (isAll || placing) return null;
    const step = isOnBeat ? 1 : FINE_STEP_S / beat;
    const begin = getBeatPosition(beats, start) + direction * step;
    const isInside = begin > -ROUNDING && begin < beats.length - 1;
    return isInside ? Math.max(0, begin) : null;
  };

  const shiftSection = (direction: -1 | 1) => {
    const begin = findBegin(direction);
    if (begin === null) return;
    playback.pause();
    moveBegin(begin);
  };

  /** Lets sections begin elsewhere. The one that was selected stays it. */
  const moveBegin = (begin: number) => {
    shiftSections(begin);
    const moved = getMixSections({ beats, shift: begin }, extent.beats);
    const target = findNearestPart(moved, begin, (part) =>
      getBeatPosition(beats, part.start),
    )!;
    onGoTo(getRest(target));
  };

  const alignToBeat = () => {
    if (isAll || placing || playback.isPlaying) return;
    moveBegin(Math.round(getBeatPosition(beats, start)));
  };

  const sections = useMemo(
    () => getMixSections(grid, isAll ? SECTION_BEATS : extent.beats),
    [grid, isAll, extent],
  );
  /** The one that the beam is in, whatever is selected. */
  const sectionNumber = sections.indexOf(findPartAt(sections, start)!) + 1;

  // Not read at the moment of an edit, but on every beat that passes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tracksParts = useMemo(() => getParts(tracks), [tracks]);

  const effects = useMemo(() => {
    const get = (effectId: ClipEffectId) =>
      getSongEffect(tracksParts, part, effectId, getTiming(beat, isOnBeat));
    return {
      crush: get('crush'),
      tone: get('tone'),
      echo: get('echo'),
      space: get('space'),
    };
  }, [tracksParts, part, beat, isOnBeat]);

  const values: PartValues = {
    ...effects,
    pitch: 0,
    length: 100,
    volume: findFirstPiece(tracks, part)?.gainDb ?? 0,
    time: toTimeSteps(movedByHand.get(MIX, start), isOnBeat, beat),
  };

  const planVolume = (value: number): Outcome => {
    const clips = changeSongGain(
      getParts(tracks),
      isAll ? null : part,
      value - values.volume,
      timing,
    );
    const time = getRestingTime();
    // At the end, where the whole mix is in view, there is nothing to hear.
    const hear = time < all.end ? time : start;
    const cut = isAll ? { hear, show: start } : at(start);
    return {
      value: limitTo(getScale('volume', isOnBeat), value),
      clips: toPreview(tracks, clips),
      span: part,
      store: () => store(clips, cut),
    };
  };

  /** Of a section. All of the mix has effects of its own. */
  const planEffect =
    (effectId: ClipEffectId) =>
    (value: number): Outcome => {
      const change = value - values[effectId];
      const parts = getParts(tracks);
      const clips = changeSongEffect(parts, part, effectId, change, timing);
      return {
        value,
        // The picture does not show it.
        clips: new Map(),
        span: part,
        store: () => store(clips, at(start)),
      };
    };

  /** All tracks go together, so on the beat that is by whole ones. */
  const planTime = (value: number): Outcome => {
    const steps = value - values.time;
    const isLater = steps > 0;
    const wanted = isOnBeat
      ? Math.sign(steps) * Math.ceil(Math.abs(steps) / 2)
      : (steps * FINE_MOVE_S) / beat;
    const edge = getBeatPosition(beats, isLater ? end : start);
    const to = Math.max(0, Math.min(beats.length - 1, edge + wanted));
    const target = getTimeAt(beats, to);
    const isMoved = Math.abs(to - edge) > ROUNDING;
    if (!isMoved) {
      const store = () =>
        message(`It is at the ${isLater ? 'end' : 'beginning'} already`, {
          type: 'info',
          key: MESSAGE_KEY,
        });
      return { value: values.time, clips: new Map(), span: part, store };
    }
    const clips = moveTime(getParts(tracks), part, target, timing);
    const begin = isLater ? target - (end - start) : target;
    const reached = isOnBeat
      ? 2 * (to - edge)
      : ((to - edge) * beat) / FINE_MOVE_S;
    return {
      value: values.time + reached,
      clips: toPreview(tracks, clips),
      span: toPlaced(part, begin),
      store: () => {
        movedByHand.move(MIX, start, begin - start);
        beginSectionAt(begin);
        store(clips, at(begin));
      },
    };
  };

  const plans = {
    // Neither can be asked for, see `reasons`.
    pitch: planVolume,
    length: planVolume,
    volume: planVolume,
    time: planTime,
    crush: planEffect('crush'),
    tone: planEffect('tone'),
    echo: planEffect('echo'),
    space: planEffect('space'),
  };

  usePartPlayback({
    listening,
    // With something to place, the beam says where.
    span: isEmpty || placing ? null : isAll ? all : part,
    isWhole: isAll,
    rest: isAll ? all.end : getRest(part),
    onKeep: (time) => {
      restRef.current = time;
    },
    onGoTo,
  });
  const why = placing
    ? 'Place it first'
    : isLoading
      ? 'Still loading'
      : isEmpty
        ? 'Nothing here yet'
        : null;
  const changes = usePartChanges({
    name:
      placing || isEmpty || !isHoldable
        ? null
        : isAll
          ? 'The mix'
          : `Section ${sectionNumber}`,
    values,
    reasons: {
      pitch: why ?? 'Not for the mix yet',
      length: why ?? 'Not for the mix yet',
      volume: why,
      time: why ?? (isAll ? 'Only for a section' : null),
      crush: why,
      tone: why,
      echo: why,
      space: why,
    },
    isOnBeat,
    plan: (kind) => plans[kind],
    onHold: () => {
      if (isAuditioning) cancel();
      else if (!isPlayedThrough()) playback.pause();
    },
    basis: tracks,
  });

  useSelectedPart(
    placing ? toPlaced(placing, placeTime) : (changes.span ?? part),
  );

  const getViews = () =>
    withSettled(
      getMixViews(grid, {
        time: playback.transportTime,
        totalTime: playback.totalTime,
      }),
      extent,
      getSettledHistory(),
    );

  usePartFinder({
    findRest: (time) => {
      if (isAll || placing) return null;
      return getRest(findNearestPart(parts, time, ({ end }) => end)!);
    },
    findView: () => {
      if (isEmpty || placing) return null;
      const shown = isAll ? all : part;
      return {
        time: isAll ? all.end : getRest(part),
        seconds: getSecondsToShow(shown),
      };
    },
    onOpen: (history) => {
      // From one panel to the other, the same view selects the same.
      const isOfMix = extent.width === 'section' || isAll;
      if (isOfMix && isChosenFor(history)) return;
      setExtent(chooseMixExtent(getViews(), history), history);
    },
    onZoom: (history) => setExtent(chooseExtent(getViews(), history), history),
  });

  const toggleFade = (kind: FadeKind) =>
    apply(
      (parts) =>
        isFaded(parts, part, kind, timing)
          ? unfadeParts(parts, part, kind, timing)
          : fadeParts(parts, part, kind, timing),
      {
        hear:
          kind === 'in' ? start : Math.max(start, end - AFTER_CUT_BEATS * beat),
        show: start,
      },
    );

  return {
    part,
    beat,
    placing,
    placeTime,
    isAll,
    sectionNumber,
    changes,
    isRendering: !isHeard,
    stepPlace,
    alignToBeat,
    canShiftSection: (direction: -1 | 1) => findBegin(direction) !== null,
    shiftSection,
    listen: () => {
      const longest = start + MAX_AUDITION_BEATS * beat;
      listen(
        { start, end: Math.min(end, longest) },
        isAll ? null : getRest(part),
      );
    },
    remove,
    repeat: () => {
      if (!isAll) beginSectionAt(end);
      apply((parts) => repeatTime(parts, part, 1, timing), at(end));
    },
    startPlacing: (isCopy: boolean) =>
      onPlacingChange({ start, end, isCopy, tracks }),
    cancelPlacing: () => onPlacingChange(null),
    place,
    isFadedIn: isFaded(tracksParts, part, 'in', timing),
    isFadedOut: isFaded(tracksParts, part, 'out', timing),
    toggleFade,
  };
}

/** Reads the notes of all tracks at the moment of an edit. */
function useParts(): (tracks: Track[]) => Part[] {
  const { trackAnalysis } = useAudioService();
  return (tracks) =>
    tracks.map((track) => getPart(track, trackAnalysis.get(track.trackId)));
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

function findFirstPiece(tracks: Track[], { start, end }: Span) {
  return tracks
    .flatMap((track) => getClips(track))
    .find((clip) => clip.start < end && getClipEnd(clip) > start);
}

function toPreview(tracks: Track[], arranged: ArrangedClips) {
  return new Map(
    tracks.map((track, i): [string, Clip[]] => {
      const clips = arranged[i] ?? undefined;
      return [track.trackId, getClips({ ...track, clips })];
    }),
  );
}

/** The other way round from `getBeatPosition`. */
function getTimeAt(beats: readonly number[], position: number): number {
  const index = Math.min(Math.floor(position), beats.length - 2);
  const [from, to] = [beats[index], beats[index + 1]];
  return from + (position - index) * (to - from);
}

function toPlaced({ start, end }: Span, at: number): Span {
  return { start: at, end: at + end - start };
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
