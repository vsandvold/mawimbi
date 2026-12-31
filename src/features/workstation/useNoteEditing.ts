import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findSplit } from '../arrange/findSplit';
import {
  findNoteAgain,
  findNoteAt,
  getAddress,
  getSelectionSpan,
  getSpans,
  type NoteAddress,
  type TrackWidth,
} from '../arrange/noteSelection';
import {
  changeEffect,
  changeGain,
  changeLength,
  changePitch,
  getEffect,
  limitMove,
  moveNotes,
  type Recording,
  removeNotes,
  restoreNotes,
} from '../arrange/operations';
import { placeSelection } from '../arrange/arrangeTrack';
import { getTiming, type Part } from '../arrange/arrangeParts';
import {
  getNoteStart,
  type PlacedNote,
  placeNotes,
} from '../arrange/placedNotes';
import {
  clearCurves,
  type FadeKind,
  placeCurves,
  stretchCurves,
} from '../arrange/curves';
import { getBeatLength, getMoveOnBeat } from '../arrange/songBeats';
import {
  type Boundaries,
  joinToPrevious,
  NO_CORRECTIONS,
  splitAt,
} from '../tracks/boundaries';
import { useFinerNotes } from '../notes/useFinerNotes';
import { useNoteEvents } from '../notes/useNoteEvents';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import {
  SET_TRACK_BOUNDARIES,
  type EditCommand,
  SET_TRACK_CLIPS,
  SET_TRACK_CURVES,
  SET_TRACK_PITCH,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import {
  type Clip,
  type ClipEffectId,
  getClipEnd,
  getClips,
} from '../tracks/clips';
import { type EventUnit } from '../tracks/eventUnit';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import { useClips } from '../tracks/useClips';
import { useTrackService } from '../tracks/useTrackService';
import useMessage from '../../shared/message';
import { keepSelection } from '../selection/keptSelection';
import {
  chooseExtent,
  type Extent,
  findNearestPart,
  findSectionShift,
  getPhrases,
  getRest,
  getSecondsToShow,
  getSections,
  getTrackParts,
  getTrackRest,
  getTrackViews,
  type Grid,
  SECTION_BEATS,
  toPart,
  type TrackPart,
  withSettled,
} from '../selection/parts';
import { setSelectedNotes } from '../selection/selectedNotes';
import { getSettledHistory } from '../selection/extent';
import { useExtent } from '../selection/useExtent';
import { usePartFinder } from '../selection/usePartFinder';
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
import {
  getLoopOnBeat,
  useListening,
  usePartPlayback,
} from './usePartPlayback';
import { type TrackEdit, useTrackArranging } from './useTrackArranging';

const UNIT_LABELS: Record<EventUnit, string> = {
  note: 'Note',
  chord: 'Chord',
  hit: 'Hit',
};
const LEAD_IN_BEATS = 2;
const TAIL_BEATS = 1;
/** Of a long selection, only its beginning is played. */
const MAX_AUDITION_BEATS = 16;
/** What a phrase or a section that repeats is a multiple of. */
const BAR_BEATS = 4;
const MESSAGE_KEY = 'edit-notes';
const NO_NOTE = -1;

/**
 * What stays selected while the beam moves through other notes, or rests where
 * another one begins at the same time, and after an edit that moved it.
 */
type Pin = {
  current: NoteAddress;
  /** All that is selected, as long as `extent` is what it was. */
  notes: NoteAddress[];
  extent: Extent;
  /** Where the beam rests. */
  time: number;
};

type NoteEditingOptions = {
  track: Track;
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

/**
 * What the edit sheet shows and does (spec 013, N1 to N4). The selection
 * follows from where the beam is and how far one has zoomed out (spec 014),
 * and every edit is played.
 */
export function useNoteEditing({
  track,
  beats,
  isOnBeat,
  movedByHand,
  isHoldable,
  mode,
  clipboard,
  onGoTo,
}: NoteEditingOptions) {
  const { trackId, startTime: homeShift, duration = 0 } = track;
  const playback = usePlaybackService();
  const edit = useProjectEdit();
  const message = useMessage();
  const { soundNote } = useTrackService();
  const listening = useListening(onGoTo);
  const { isAuditioning, isLooping, audition, cancel } = listening;
  /** The beam moves meanwhile, but not what is selected. */
  const isKept = isAuditioning || isLooping;
  const { events, unit, analysis } = useNoteEvents(track);
  const isRefining = useFinerNotes(trackId, analysis?.melody);
  const clips = useClips(track);
  const curves = track.curves ?? null;
  const { extent, sectionShift, setExtent, shiftSections } = useExtent();
  const { width } = extent;
  const [pin, setPin] = useState<Pin | null>(null);

  const recording = useMemo<Recording>(
    () => ({ duration, homeShift }),
    [duration, homeShift],
  );
  const notes = useMemo(
    () => placeNotes(events ?? [], clips, duration, homeShift),
    [events, clips, duration, homeShift],
  );
  const currentIndex = usePlaybackPosition((time) => {
    const isPinned = pin && (isKept || pin.time === time);
    const note =
      (isPinned && findNoteAgain(notes, pin.current)) ||
      findNoteAt(notes, time);
    return note ? notes.indexOf(note) : NO_NOTE;
  });
  const current = notes[currentIndex] ?? null;
  const isPinned =
    usePlaybackPosition((time) =>
      pin && (isKept || pin.time === time) ? 1 : 0,
    ) === 1;

  const grid = useMemo<Grid>(
    () => ({ beats, shift: sectionShift }),
    [beats, sectionShift],
  );
  const phrases = useMemo(
    () => getPhrases(notes, unit, grid),
    [notes, unit, grid],
  );
  const parts = useMemo(
    () => getTrackParts(notes, phrases, extent, grid),
    [notes, phrases, extent, grid],
  );
  const part = useMemo(() => findPartOf(parts, current), [parts, current]);
  const selected = useMemo(() => {
    const kept =
      isPinned && pin?.extent === extent
        ? pin.notes.flatMap((address) => findNoteAgain(notes, address) ?? [])
        : [];
    return kept.length > 0 ? [...new Set(kept)] : (part?.notes ?? []);
  }, [isPinned, pin, extent, notes, part]);
  const spans = getSpans(selected, width, clips, recording);
  const isRemoved =
    width === 'all'
      ? clips.length === 0
      : selected.every((note) => note.isRemoved);

  const pinTo = (part: PlacedNote[], time: number) => {
    const addresses = part.map(getAddress);
    setPin({
      current: addresses.at(-1)!,
      notes: addresses,
      extent,
      time,
    });
  };

  /**
   * Once the zoom shows notes whole, they rest at their end, as other parts do.
   * A hit is only seen while it sounds.
   */
  const isNoteShownWhole = () =>
    width === 'note' && unit !== 'hit' && getSettledHistory() !== null;
  const getPartRest = (part: TrackPart) =>
    isNoteShownWhole() ? getRest(part) : getTrackRest(notes, part, width);

  /** While a part is played, the beam moves, but it comes back to here. */
  const landingRef = useRef(0);
  const getRestingTime = () =>
    isAuditioning ? landingRef.current : playback.transportTime;

  /**
   * An edit that makes a phrase longer does not move the view. It moves only
   * if something else would be selected otherwise.
   */
  const getLandingOn = (part: PlacedNote[]) => {
    const time = getRestingTime();
    const atBeam = findNoteAt(notes, time);
    const isShown = width !== 'note' && atBeam && part.includes(atBeam);
    return isShown ? time : getPartRest(toPart(part));
  };

  const listen = (note: PlacedNote | null) => {
    const time = getRestingTime();
    const isAll = width === 'all';
    const heard =
      note === null || isAll
        ? []
        : selected.includes(note)
          ? selected
          : findPartOf(parts, note)!.notes;
    const isPart = heard.length > 0;
    const landing = isPart ? getLandingOn(heard) : time;
    const span = isPart
      ? getSelectionSpan(heard)
      : // At the end, where all of it is in view, there is nothing to hear.
        { start: time < whole.end ? time : whole.start, end: Infinity };
    const beat = getBeatLength(beats, span.start);
    landingRef.current = landing;
    if (isPart) pinTo(heard, landing);
    audition({
      from: Math.max(0, span.start - LEAD_IN_BEATS * beat),
      to: Math.min(
        span.end + TAIL_BEATS * beat,
        span.start + MAX_AUDITION_BEATS * beat,
      ),
      landing,
    });
  };

  /** What is changed of a whole track, or in a loop, is heard anyway. */
  const isPlayedThrough = () =>
    isLooping || (width === 'all' && playback.isPlaying && !isAuditioning);

  const semitones = track.pitchSemitones ?? ORIGINAL_PITCH;
  const heardTracks = useMemo(() => [track], [track]);
  const isHeard = useIsHeard(heardTracks);

  // Every edit is heard, and so is its undo, once its sound is there.
  const knownRef = useRef({ clips, curves, notes, semitones });
  const listenRef = useRef(listen);
  listenRef.current = (note) => {
    if (!isPlayedThrough()) listen(note);
  };
  useEffect(() => {
    if (!isHeard) return;
    const before = knownRef.current;
    knownRef.current = { clips, curves, notes, semitones };
    const isSame =
      before.clips === clips &&
      before.curves === curves &&
      before.semitones === semitones;
    if (isSame) return;
    const changed = findChanged(before.notes, notes);
    const isCurrent = changed.some(({ index }) => index === current?.index);
    const note = isCurrent ? current : (changed[0] ?? current);
    listenRef.current(note);
  }, [clips, curves, notes, current, semitones, isHeard]);

  /** `toStart` is where a note then begins. All of them stay selected. */
  const editClips = (
    next: Clip[] | null,
    toStart?: (note: PlacedNote) => number,
    nextCurves = curves,
  ) => store({ clips: next, curves: nextCurves }, toStart);

  const store = (
    next: TrackEdit,
    toStart: (note: PlacedNote) => number = getNoteStart,
    edited: readonly PlacedNote[] = selected,
  ) => {
    const commands: EditCommand[] = [];
    if (next.clips !== undefined) {
      commands.push([SET_TRACK_CLIPS, { trackId, clips: next.clips }]);
    }
    if (next.curves !== undefined) {
      commands.push([SET_TRACK_CURVES, { trackId, curves: next.curves }]);
    }
    const result = edit(commands);
    if (!result.ok) {
      message(result.reason, { type: 'error', key: MESSAGE_KEY });
    } else if (result.changed && edited.length > 0) {
      const addresses = edited.map((note) => ({
        eventStart: note.event.start,
        start: toStart(note),
      }));
      const { transportTime: time } = playback;
      const index = current ? edited.indexOf(current) : -1;
      setPin({
        current: addresses.at(index)!,
        notes: addresses,
        extent,
        time,
      });
    }
  };

  const whole = getClipsSpan(clips, recording);
  const span =
    width === 'all' || selected.length === 0
      ? whole
      : getSelectionSpan(selected);
  const trackPart: Part = { clips, notes, recording };
  const selection = { notes: selected, spans };
  const arranging = useTrackArranging({
    part: trackPart,
    curves,
    selection,
    span,
    width,
    counted: part?.counted ?? null,
    beats,
    isOnBeat,
    onEdit: (next, shift, { notes: edited }) =>
      store(next, (note) => getNoteStart(note) + shift, edited),
    getRestingTime,
  });

  useLayoutEffect(() => {
    if (width === 'all') keepSelection({ kind: 'track', trackId });
    else if (selected.length === 0) keepSelection(null);
    else {
      const addresses = selected.map(getAddress);
      keepSelection({ kind: 'notes', trackId, notes: addresses });
    }
  }, [trackId, width, selected]);
  const getHome = ({ event }: PlacedNote) => event.start + homeShift;

  const editBoundaries = (next: Boundaries | null, refusal: string) => {
    if (!next) {
      message(refusal, { type: 'info', key: MESSAGE_KEY });
      return;
    }
    if (current) pinTo([current], playback.transportTime);
    const result = edit([
      [SET_TRACK_BOUNDARIES, { trackId, boundaries: next }],
    ]);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
  };

  const begin = selected[0] ? getNoteStart(selected[0]) : whole.start;
  const pieces: readonly Piece[] = width === 'all' ? clips : selected;
  const [{ semitones: ownSemitones = 0, stretch = 1 } = NO_PIECE] = pieces;
  const gains = getValues(pieces, ({ gainDb = 0 }) => gainDb);
  // Those of a whole track are not in its clips.
  const effects = useMemo(
    () => ({
      crush: getEffect(clips, selected, 'crush'),
      tone: getEffect(clips, selected, 'tone'),
      echo: getEffect(clips, selected, 'echo'),
      space: getEffect(clips, selected, 'space'),
    }),
    [clips, selected],
  );
  const beat = getBeatLength(beats, begin);
  const measure: Measure = {
    isOnBeat,
    beat,
    seconds: arranging.fadeSeconds,
    // All of it stays near where it was.
    reach: width === 'all' ? 0 : arranging.copyLength,
  };
  const values: PartValues = {
    ...effects,
    pitch: width === 'all' ? semitones : ownSemitones,
    length: 100 * stretch,
    // A fade gives each piece another one.
    volume: gains.length > 0 ? Math.max(...gains) : 0,
    time: toTimeSteps(
      movedByHand.get(nameForHand(trackId, selected[0]), begin),
      isOnBeat,
      beat,
    ),
    fadeIn: arranging.getFade('in'),
    fadeOut: arranging.getFade('out'),
    clone: 0,
  };

  const planPitch = (value: number): Outcome => {
    const change = value - values.pitch;
    const next = changePitch(clips, spans, change, recording);
    const limited = limitTo(getScale('pitch', measure), value);
    // One render for all of it, and it stays apart from what the notes have.
    const storeAll = () => {
      const result = edit([[SET_TRACK_PITCH, { trackId, semitones: limited }]]);
      if (!result.ok) {
        message(result.reason, { type: 'error', key: MESSAGE_KEY });
      }
    };
    return {
      value: limited,
      clips: toPreview(next),
      span,
      store: width === 'all' ? storeAll : () => editClips(next),
    };
  };

  const planVolume = (value: number): Outcome => {
    const next = changeGain(clips, spans, value - values.volume, recording);
    return {
      value: limitTo(getScale('volume', measure), value),
      clips: toPreview(next),
      span,
      store: () => editClips(next),
    };
  };

  const planEffect =
    (effectId: ClipEffectId) =>
    (value: number): Outcome => {
      const change = value - values[effectId];
      const next = changeEffect(clips, spans, effectId, change, recording);
      return {
        value,
        // The picture does not show it.
        clips: new Map(),
        span,
        store: () => editClips(next),
      };
    };

  const cuts = notes.map(({ from }) => from);
  const planLength = (value: number): Outcome => {
    const limited = limitTo(getScale('length', measure), value);
    const ratio = limited / values.length;
    const next = changeLength(clips, spans, ratio, recording, cuts);
    return {
      value: limited,
      clips: toPreview(next),
      span: { ...span, end: span.start + (span.end - span.start) * ratio },
      store: () =>
        editClips(
          next,
          (note) => begin + (getNoteStart(note) - begin) * ratio,
          stretchCurves(curves, span, ratio),
        ),
    };
  };

  /** So many steps, but not to before the song. */
  const getMove = (steps: number) => {
    const wanted = isOnBeat
      ? getMoveOnBeat(beats, begin, steps)
      : steps * FINE_MOVE_S;
    const moved = limitMove(clips, spans, wanted);
    return { moved, reached: wanted === 0 ? steps : steps * (moved / wanted) };
  };

  const planTime = (value: number): Outcome => {
    const { moved, reached } = getMove(value - values.time);
    const next = moveNotes(clips, spans, moved, recording);
    const store = () => {
      if (moved === 0) {
        message('It is at the beginning already', {
          type: 'info',
          key: MESSAGE_KEY,
        });
        return;
      }
      const place = { shift: moved, isCopy: false, isAdded: true };
      editClips(
        next,
        (note) => getNoteStart(note) + moved,
        placeCurves(curves, span, place),
      );
      const parts = selected.length > 0 ? selected : [undefined];
      for (const note of parts) {
        const start = note ? getNoteStart(note) : begin;
        movedByHand.move(nameForHand(trackId, note), start, moved);
      }
    };
    return {
      value: values.time + reached,
      clips: toPreview(next),
      span: { start: span.start + moved, end: span.end + moved },
      store,
    };
  };

  const planClone = (value: number): Outcome => {
    const { moved, reached } = getMove(value);
    const place = { shift: moved, isCopy: true, isAdded: width === 'note' };
    const timing = getTiming(beat, isOnBeat);
    const next =
      moved === 0 ? clips : placeSelection(trackPart, selection, place, timing);
    return {
      value: reached,
      clips: toPreview(next),
      span: { start: span.start + moved, end: span.end + moved },
      store: () => {
        // On top of itself, it would only be louder.
        if (moved === 0) return;
        editClips(
          next,
          (note) => getNoteStart(note) + moved,
          placeCurves(curves, span, place),
        );
      },
    };
  };

  const planFade =
    (kind: FadeKind) =>
    (value: number): Outcome => {
      const next = arranging.fade(kind, value);
      return {
        value,
        clips: new Map(),
        curves: new Map([[trackId, next]]),
        span,
        store: () => store({ curves: next }),
      };
    };

  const plans: Record<ChangeKind, (value: number) => Outcome> = {
    pitch: planPitch,
    length: planLength,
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

  const toPreview = (next: readonly Clip[] | null) =>
    new Map([
      [
        trackId,
        getClips({
          startTime: homeShift,
          duration,
          clips: next ? [...next] : undefined,
        }),
      ],
    ]);

  const isEditable = duration > 0 && (width === 'all' || current !== null);
  const nextStart = part
    ? (parts[parts.indexOf(part) + 1]?.start ?? null)
    : null;
  usePartPlayback({
    listening,
    span: isEditable ? span : null,
    loop:
      width === 'all' || !isOnBeat || beats.length < 2
        ? span
        : (part?.counted ??
          getLoopOnBeat(
            span,
            beats,
            width === 'note' ? 1 : BAR_BEATS,
            nextStart,
          )),
    isWhole: width === 'all',
    rest:
      width !== 'all' && selected.length > 0
        ? getPartRest(toPart(selected))
        : span.end,
    onKeep: (time) => {
      landingRef.current = time;
      if (selected.length > 0) pinTo(selected, time);
    },
    onGoTo,
  });
  const isSearching = events === null || isRefining;

  /** The selection follows the beam, which has to rest for that. */
  const hold = () => {
    if (isAuditioning) cancel();
    else if (!isPlayedThrough()) playback.pause();
    if (selected.length > 0) pinTo(selected, playback.transportTime);
  };

  const sections = useMemo(
    () =>
      getSections(
        phrases,
        grid,
        width === 'section' ? extent.beats : SECTION_BEATS,
      ),
    [phrases, grid, width, extent],
  );

  const findShift = (direction: -1 | 1) =>
    width === 'section' && part
      ? findSectionShift(part, phrases, beats, direction)
      : null;

  /** Lets sections begin elsewhere. The one that was selected stays it. */
  const shiftSection = (direction: -1 | 1) => {
    const shift = findShift(direction);
    if (!part || shift === null) return;
    const moved = getSections(phrases, { beats, shift }, extent.beats);
    const first = part.first + direction;
    const target = part.counted
      ? findNearestPart(moved, beats[shift], getCountedStart)
      : moved.find((section) => section.first === first);
    playback.pause();
    shiftSections(shift);
    if (!target) return;
    const rest = getTrackRest(notes, target, width);
    pinTo(target.notes, rest);
    onGoTo(rest);
  };

  const selectShown = (history: number) => {
    const views = getTrackViews(notes, phrases, current, grid, {
      time: playback.transportTime,
      totalTime: playback.totalTime,
    });
    const settled = withSettled(views, extent, getSettledHistory());
    setExtent(chooseExtent(settled, history), history);
  };

  usePartFinder({
    findRest: (time) => {
      if (width === 'all') return null;
      const target = findNearestPart(parts, time, (part) =>
        width === 'note' && !isNoteShownWhole() ? part.start : part.end,
      );
      if (!target) return null;
      const rest = getPartRest(target);
      pinTo(target.notes, rest);
      return rest;
    },
    findView: () => {
      // While notes are being found, all of the track is only a stand-in.
      if (!isEditable || isSearching) return null;
      if (width === 'all') {
        return { time: whole.end, seconds: getSecondsToShow(whole) };
      }
      const shown = toPart(selected);
      const time =
        width === 'note' && unit !== 'hit'
          ? getRest(shown)
          : getTrackRest(notes, shown, width);
      if (!playback.isPlaying) pinTo(selected, time);
      return { time, seconds: getSecondsToShow(shown) };
    },
    onOpen: selectShown,
    onZoom: selectShown,
  });

  const paste = () => {
    const { copy } = clipboard;
    if (copy?.kind === 'track' && copy.trackId === trackId) {
      arranging.paste(copy);
      return;
    }
    const from = copy?.kind === 'mix' ? 'the whole mix' : 'another track';
    message(`This was copied from ${from}, and can only be pasted there`, {
      type: 'info',
      key: MESSAGE_KEY,
    });
  };

  const beginnings = (events ?? []).map(({ start }) => start);
  const corrections = track.boundaries ?? NO_CORRECTIONS;

  const split = () => {
    const percepts = analysis?.percepts;
    if (!current || !percepts) return;
    const { event, to } = current;
    const time = findSplit(percepts, event.start, Math.min(event.end, to));
    editBoundaries(
      time === null ? null : splitAt(corrections, beginnings, time),
      `This ${unit} is too short to split`,
    );
  };

  const join = () => {
    if (!current) return;
    const next = beginnings.find((start) => start > current.event.start);
    editBoundaries(
      next === undefined ? null : joinToPrevious(corrections, beginnings, next),
      `There is no ${unit} after this one`,
    );
  };

  const place = {
    note: currentIndex + 1,
    phrase: findIndexOf(phrases, current) + 1,
    section: findIndexOf(sections, current) + 1,
  };
  const unitLabel = UNIT_LABELS[unit ?? 'note'];
  const changes = usePartChanges({
    name:
      !isEditable || !isHoldable
        ? null
        : namePart(extent.width, unitLabel, place),
    values,
    reasons: getReasons({
      isEditable,
      isSearching,
      isRemoved,
      isAll: width === 'all',
      unit,
    }),
    measure,
    mode,
    plan: (kind) => plans[kind],
    onHold: hold,
    onChange: (kind, value) => {
      const [note] = selected;
      if (kind !== 'pitch' || width !== 'note' || !note) return;
      // It is heard in the loop, once the finger lifts.
      if (playback.isPlaying) return;
      const { event, to, gainDb } = note;
      soundNote(trackId, {
        offset: event.start,
        length: Math.min(event.end, to) - event.start,
        semitones: value,
        gainDb,
      });
    },
    basis: clips,
  });

  useSelectedNotes({
    trackId,
    selected,
    whole: width === 'all' ? (changes.span ?? whole) : null,
    changed: changes.span,
    isLit: isKept || !playback.isPlaying,
    semitones,
  });

  return {
    unit,
    current,
    selected,
    isRemoved,
    isSearching,
    isEditable,
    unitLabel,
    changes,
    isRendering: !isHeard,
    gains,
    pitches:
      width === 'all'
        ? [semitones]
        : getValues(pieces, ({ semitones = 0 }) => semitones),
    stretches: getValues(pieces, ({ stretch = 1 }) => stretch),
    noteNumber: currentIndex + 1,
    noteCount: notes.length,
    extent,
    /** The kinds of part that the beam is in, and which one of each. */
    place,
    phraseCount: phrases.length,
    /** Of a part that is counted in beats, or null. */
    beatCount: part?.counted?.count ?? null,
    copy: () =>
      clipboard.onCopy({ kind: 'track', trackId, ...arranging.copy() }),
    canPaste: clipboard.copy !== null,
    paste,
    startHere: arranging.startHere,
    endHere: arranging.endHere,
    remove: () =>
      editClips(
        removeNotes(clips, spans, recording),
        getHome,
        clearCurves(curves, span),
      ),
    restore: () => editClips(restoreNotes(clips, spans, recording), getHome),
    split,
    join,
    canShiftSection: (direction: -1 | 1) => findShift(direction) !== null,
    shiftSection,
    /** What a section goes on by. */
    shiftUnit: part?.counted ? ('beat' as const) : ('phrase' as const),
  };
}

type Span = { start: number; end: number };

type SelectedNotesOptions = {
  trackId: string;
  selected: PlacedNote[];
  /** Of the whole track, if that is selected. */
  whole: Span | null;
  /** Where the selection would be, while it is changed. */
  changed: Span | null;
  isLit: boolean;
  semitones: number;
};

/** Tells the picture and the song strip. */
function useSelectedNotes({
  trackId,
  selected,
  whole,
  changed,
  isLit,
  semitones,
}: SelectedNotesOptions): void {
  const { start: wholeStart, end: wholeEnd } = whole ?? {};
  const { start: changedStart, end: changedEnd } = changed ?? {};
  useLayoutEffect(() => {
    const isWhole = wholeStart !== undefined && wholeEnd !== undefined;
    if (selected.length === 0 && !isWhole) {
      setSelectedNotes(null);
      return;
    }
    const { start, end } = isWhole
      ? { start: wholeStart, end: wholeEnd }
      : changedStart !== undefined && changedEnd !== undefined
        ? { start: changedStart, end: changedEnd }
        : getSelectionSpan(selected);
    const [first] = selected;
    const isSilent =
      !isWhole && isLit && selected.length === 1 && first.isRemoved;
    const midi = first?.event.pitches.at(-1);
    setSelectedNotes({
      trackId,
      start,
      end,
      // All of a track is no part that has to stand out.
      isLit: isLit && !isWhole,
      silent: isSilent
        ? { midi: midi === undefined ? null : midi + semitones }
        : null,
    });
  }, [
    trackId,
    selected,
    wholeStart,
    wholeEnd,
    changedStart,
    changedEnd,
    isLit,
    semitones,
  ]);
  useLayoutEffect(() => () => setSelectedNotes(null), []);
}

type Place = { note: number; phrase: number; section: number };

function namePart(width: TrackWidth, unitLabel: string, place: Place): string {
  switch (width) {
    case 'all':
      return 'Whole track';
    case 'section':
      return `Section ${place.section}`;
    case 'phrase':
      return `Phrase ${place.phrase}`;
    case 'note':
      return `${unitLabel} ${place.note}`;
  }
}

type Situation = {
  isEditable: boolean;
  isSearching: boolean;
  isRemoved: boolean;
  isAll: boolean;
  unit: EventUnit | null;
};

/** Why each of them cannot be changed, or null if it can. */
function getReasons({
  isEditable,
  isSearching,
  isRemoved,
  isAll,
  unit,
}: Situation): Record<ChangeKind, string | null> {
  const why = !isEditable
    ? isSearching
      ? 'Finding the notes…'
      : 'No notes found'
    : isRemoved
      ? 'It is deleted'
      : null;
  const isHit = unit === 'hit';
  return {
    // All of a track can be shifted, whatever is on it.
    pitch: why ?? (isHit && !isAll ? 'Hits have no pitch' : null),
    length:
      why ??
      (isAll ? 'Not for a whole track yet' : isHit ? 'Not for hits' : null),
    volume: why,
    time: why,
    fadeIn: why,
    fadeOut: why,
    clone: why ?? (isAll ? 'Not for a whole track' : null),
    crush: why,
    tone: why,
    echo: why,
    space: why,
  };
}

/** What `MovedByHand` knows it by: a note, or the track if it has none. */
function nameForHand(trackId: string, note: PlacedNote | undefined): string {
  return note ? `${trackId} ${note.event.start}` : trackId;
}

function findPartOf(
  parts: readonly TrackPart[],
  note: PlacedNote | null,
): TrackPart | null {
  return parts[findIndexOf(parts, note)] ?? null;
}

function findIndexOf(
  parts: readonly TrackPart[],
  note: PlacedNote | null,
): number {
  return note ? parts.findIndex(({ notes }) => notes.includes(note)) : NO_NOTE;
}

function getCountedStart({ start, counted }: TrackPart): number {
  return counted?.start ?? start;
}

function findChanged(before: PlacedNote[], after: PlacedNote[]): PlacedNote[] {
  const describe = (note: PlacedNote) => {
    const { index, shift, stretch, isRemoved, gainDb, semitones } = note;
    const times = `${shift.toFixed(3)} ${stretch.toFixed(3)}`;
    return `${index} ${times} ${isRemoved} ${gainDb} ${semitones}`;
  };
  const known = new Set(before.map(describe));
  return after.filter((note) => !known.has(describe(note)));
}

type Piece = Pick<Clip, 'gainDb' | 'semitones' | 'stretch'>;
const NO_PIECE: Piece = {};

function getValues(
  parts: readonly Piece[],
  getValue: (piece: Piece) => number,
): number[] {
  return [...new Set(parts.map(getValue))];
}

/** Where the track is heard, or would be if it were not silent. */
function getClipsSpan(
  clips: readonly Clip[],
  { duration, homeShift }: Recording,
): Span {
  if (clips.length === 0)
    return { start: homeShift, end: homeShift + duration };
  return {
    start: Math.min(...clips.map(({ start }) => start)),
    end: Math.max(...clips.map(getClipEnd)),
  };
}
