import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  type ArrangedClips,
  changeSongEffect,
  changeSongGain,
  copyTime,
  getSongEffect,
  getSongGain,
  moveTime,
  pasteTime,
  removeTime,
} from '../arrange/arrangeSong';
import {
  copyTimeOfCurves,
  type FadeKind,
  getFadeSeconds,
  getMixFadeSpan,
  moveTimeOfCurves,
  pasteTimeOfCurves,
  removeTimeOfCurves,
  setFade,
} from '../arrange/curves';
import { getSongEnd } from '../arrange/getSongGrid';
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
  SET_MIX_CURVES,
  SET_TRACK_CLIPS,
  SET_TRACK_CURVES,
} from '../project/projectPageReducer';
import { useMixCurves } from '../project/useMixCurves';
import useProjectEdit from '../project/useProjectEdit';
import { type Clip, type ClipEffectId, getClips } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type Track, type TrackId } from '../tracks/types';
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
import { WHOLE_MIX } from '../selection/trackInFocus';
import {
  type SelectedNotes,
  setSelectedNotes,
} from '../selection/selectedNotes';
import { type Clipboard } from './clipboard';
import { type MovedByHand } from './MovedByHand';
import {
  type ChangeKind,
  type EditMode,
  FINE_MOVE_S,
  getScale,
  limitTo,
  type Measure,
  type PartValues,
  toTimeSteps,
} from './partChanges';
import { useIsHeard } from './useIsHeard';
import { type Outcome, usePartChanges } from './usePartChanges';
import { useListening, usePartPlayback } from './usePartPlayback';

const LEAD_IN_BEATS = 2;
/** Enough to hear how it goes on after a cut. */
const AFTER_CUT_BEATS = 4;
const MESSAGE_KEY = 'edit-song';
const ROUNDING = 1e-6;
/** Off the beat, sections begin this much earlier or later. */
const FINE_STEP_S = 0.1;
/** The beam rests a little before the end of what it is about. */
const NEAR_END_S = 0.05;
/** What becomes of the fades of a track, or of the mix. */
type ChangeCurves = (
  curves: Curves | null,
  whose: TrackId | typeof WHOLE_MIX,
) => Curves | null;
const keepCurves: ChangeCurves = (curves) => curves;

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
  /** What a finger then changes. */
  mode: EditMode;
  clipboard: Clipboard;
  onGoTo: (time: number) => void;
};

/** What the edit sheet does to all tracks at once (spec 013, goals 6 to 9). */
export function useSongEditing({
  tracks,
  beats,
  isOnBeat,
  movedByHand,
  isHoldable,
  mode,
  clipboard,
  onGoTo,
}: SongEditingOptions) {
  const playback = usePlaybackService();
  const edit = useProjectEdit();
  const mixCurves = useMixCurves();
  const message = useMessage();
  const getParts = useParts();
  const listening = useListening(onGoTo);
  const { isAuditioning, isLooping, audition, cancel } = listening;
  const { extent, sectionShift, setExtent, shiftSections } = useExtent();
  const isAll = extent.width === 'all';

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
  const beat = getBeatLength(beats, start);
  const timing = getTiming(beat, isOnBeat);

  const getRestingTime = () =>
    isAuditioning ? restRef.current : playback.transportTime;

  /** Without `rest`, the beam goes back to where it was. */
  const listen = (span: Span, rest: number | null) => {
    const landing = rest ?? getRestingTime();
    restRef.current = landing;
    audition({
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
  const knownRef = useRef({ tracks, mixCurves });
  const listenRef = useRef(listen);
  listenRef.current = (span, rest) => {
    if (!isPlayedThrough()) listen(span, rest);
  };
  useEffect(() => {
    if (!isHeard) return;
    const known = knownRef.current;
    const isSame =
      known.mixCurves === mixCurves && isSameArrangement(known.tracks, tracks);
    knownRef.current = { tracks, mixCurves };
    if (isSame) return;
    const { hear, show } = cutRef.current ?? { hear: start, show: start };
    cutRef.current = null;
    const end = hear + AFTER_CUT_BEATS * beat;
    const shown = isAll ? null : findPartAt(parts, show);
    // What repeats is then the part where it was moved to.
    if (isLooping && shown) restRef.current = getRest(shown);
    listenRef.current({ start: hear, end }, shown && getRest(shown));
  }, [tracks, mixCurves, isHeard, start, beat, parts, isAll, isLooping]);

  useLayoutEffect(
    () => keepSelection({ kind: 'song', start, end }),
    [start, end],
  );

  const isLoading = tracks.some(({ duration }) => duration === undefined);

  /** `cut` is where one hears best what it did, and then sees it. */
  const apply = (
    arrange: (parts: Part[]) => ArrangedClips,
    changeCurves: ChangeCurves,
    cut: Cut,
  ) => {
    if (refuseWhileLoading()) return;
    store(arrange(getParts(tracks)), cut, changeCurves);
  };

  const refuseWhileLoading = () => {
    if (isLoading) {
      message('The tracks are still loading', {
        type: 'info',
        key: MESSAGE_KEY,
      });
    }
    return isLoading;
  };

  const store = (
    arranged: ArrangedClips,
    cut: Cut,
    changeCurves = keepCurves,
  ) => {
    const ofTracks = tracks.flatMap(({ trackId, curves }, i): EditCommand[] => [
      [SET_TRACK_CLIPS, { trackId, clips: arranged[i] }],
      [
        SET_TRACK_CURVES,
        { trackId, curves: changeCurves(curves ?? null, trackId) },
      ],
    ]);
    const ofMix = changeCurves(mixCurves ?? null, WHOLE_MIX);
    commit([...ofTracks, [SET_MIX_CURVES, { curves: ofMix }]], cut);
  };

  const commit = (commands: EditCommand[], cut: Cut) => {
    cutRef.current = cut;
    const result = edit(commands);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
    if (!result.ok || !result.changed) cutRef.current = null;
  };

  const remove = () => {
    // Nothing worth keeping is before the first beat.
    const isFirst = isOnBeat && start === beats[0];
    const span = { start: isFirst ? 0 : start, end };
    apply(
      (parts) => removeTime(parts, span, timing),
      (curves) => removeTimeOfCurves(curves, span),
      at(span.start),
    );
  };

  /** So that what was put there is a part again. */
  const beginSectionAt = (time: number) =>
    shiftSections(getBeatPosition(beats, time));

  const copy = () => {
    if (refuseWhileLoading()) return;
    const parts = getParts(tracks);
    clipboard.onCopy({
      kind: 'mix',
      span: { start, end },
      parts: new Map(
        tracks.map(({ trackId, curves = null }, i) => [
          trackId,
          { part: parts[i], curves },
        ]),
      ),
      mixCurves: mixCurves ?? null,
    });
  };

  /** After the section, or where the beam is in all of the mix. */
  const paste = () => {
    const { copy } = clipboard;
    if (copy?.kind !== 'mix') {
      message('This was copied from a track, and can only be pasted there', {
        type: 'info',
        key: MESSAGE_KEY,
      });
      return;
    }
    const time = getRestingTime();
    const isAfter = !isAll || time > end - NEAR_END_S;
    const here = isOnBeat ? getBeatSpan(beats, time, 1).start : time;
    const to = isAfter ? end : here;
    const { span, parts: copied } = copy;
    if (!isAll) beginSectionAt(to);
    apply(
      (parts) => {
        const inOrder = tracks.map(
          ({ trackId }) => copied.get(trackId)?.part ?? null,
        );
        return pasteTime(parts, inOrder, span, { to, isAfter }, timing);
      },
      (curves, whose) => {
        const before =
          whose === WHOLE_MIX ? copy.mixCurves : copied.get(whose)?.curves;
        return pasteTimeOfCurves(curves, before, span, to);
      },
      at(to),
    );
  };

  /** Where the section begins a step earlier or later, counted in beats. */
  const findBegin = (direction: -1 | 1): number | null => {
    if (isAll) return null;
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
    if (isAll || playback.isPlaying) return;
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

  const volume = useMemo(
    () =>
      getSongGain(tracksParts, isAll ? null : part, getTiming(beat, isOnBeat)),
    [tracksParts, isAll, part, beat, isOnBeat],
  );

  const songEnd = useMemo(() => getSongEnd(tracks), [tracks]);
  const fadeSpan = getMixFadeSpan(part, songEnd);
  const measure: Measure = {
    isOnBeat,
    beat,
    seconds: fadeSpan.end - fadeSpan.start,
    reach: isAll ? 0 : end - start,
  };

  const values: PartValues = {
    ...effects,
    pitch: 0,
    length: 100,
    volume,
    time: toTimeSteps(movedByHand.get(MIX, start), isOnBeat, beat),
    fadeIn: getFadeSeconds(mixCurves, 'volume', fadeSpan, 'in'),
    fadeOut: getFadeSeconds(mixCurves, 'volume', fadeSpan, 'out'),
    clone: 0,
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
      value: limitTo(getScale('volume', measure), value),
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
  const toBeats = (steps: number) =>
    isOnBeat
      ? Math.sign(steps) * Math.ceil(Math.abs(steps) / 2)
      : (steps * FINE_MOVE_S) / beat;
  const toSteps = (count: number) =>
    isOnBeat ? 2 * count : (count * beat) / FINE_MOVE_S;

  const planTime = (value: number): Outcome => {
    const steps = value - values.time;
    const isLater = steps > 0;
    const wanted = toBeats(steps);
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
    return {
      value: values.time + toSteps(to - edge),
      clips: toPreview(tracks, clips),
      span: toPlaced(part, begin),
      store: () => {
        movedByHand.move(MIX, start, begin - start);
        beginSectionAt(begin);
        store(clips, at(begin), (curves) =>
          moveTimeOfCurves(curves, part, target),
        );
      },
    };
  };

  /**
   * Time is put in for the copy, so within the part there is no place for it:
   * the nearest is right after the part, or right before it.
   */
  const planClone = (value: number): Outcome => {
    const [first, last] = [start, end].map((time) =>
      getBeatPosition(beats, time),
    );
    const wanted = first + toBeats(value);
    const to =
      value > 0
        ? Math.min(beats.length - 1, Math.max(last, wanted))
        : Math.max(0, Math.min(first, wanted));
    if (value === 0) {
      return { value, clips: new Map(), span: part, store: () => {} };
    }
    const target = getTimeAt(beats, to);
    const clips = copyTime(getParts(tracks), part, target, timing);
    return {
      value: toSteps(to - first),
      clips: toPreview(tracks, clips),
      span: toPlaced(part, target),
      store: () => {
        beginSectionAt(target);
        store(clips, at(target), (curves) =>
          copyTimeOfCurves(curves, part, target),
        );
      },
    };
  };

  const planFade =
    (kind: FadeKind) =>
    (value: number): Outcome => {
      const curves = setFade(mixCurves, 'volume', fadeSpan, kind, value);
      const isAtEnd = kind === 'out';
      const hear = isAtEnd
        ? Math.max(start, end - AFTER_CUT_BEATS * beat)
        : start;
      return {
        value,
        clips: new Map(),
        curves: new Map([[WHOLE_MIX, curves]]),
        span: part,
        store: () =>
          commit([[SET_MIX_CURVES, { curves }]], { hear, show: start }),
      };
    };

  const plans: Record<ChangeKind, (value: number) => Outcome> = {
    // Neither can be asked for, see `reasons`.
    pitch: planVolume,
    length: planVolume,
    volume: planVolume,
    time: planTime,
    clone: planClone,
    fadeIn: planFade('in'),
    fadeOut: planFade('out'),
    crush: planEffect('crush'),
    tone: planEffect('tone'),
    echo: planEffect('echo'),
    space: planEffect('space'),
  };

  usePartPlayback({
    listening,
    span: isEmpty ? null : isAll ? all : part,
    isWhole: isAll,
    rest: isAll ? all.end : getRest(part),
    onKeep: (time) => {
      restRef.current = time;
    },
    onGoTo,
  });
  const why = isLoading ? 'Still loading' : isEmpty ? 'Nothing here yet' : null;
  const changes = usePartChanges({
    name:
      isEmpty || !isHoldable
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
      clone: why ?? (isAll ? 'Only for a section' : null),
      fadeIn: why,
      fadeOut: why,
      crush: why,
      tone: why,
      echo: why,
      space: why,
    },
    measure,
    mode,
    plan: (kind) => plans[kind],
    onHold: () => {
      if (isAuditioning) cancel();
      else if (!isPlayedThrough()) playback.pause();
    },
    basis: tracks,
  });

  useSelectedPart(changes.span ?? part);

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
      if (isAll) return null;
      return getRest(findNearestPart(parts, time, ({ end }) => end)!);
    },
    findView: () => {
      if (isEmpty) return null;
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

  return {
    part,
    beat,
    isAll,
    sectionNumber,
    changes,
    isRendering: !isHeard,
    alignToBeat,
    canShiftSection: (direction: -1 | 1) => findBegin(direction) !== null,
    shiftSection,
    remove,
    copy,
    canPaste: clipboard.copy !== null,
    paste,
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
