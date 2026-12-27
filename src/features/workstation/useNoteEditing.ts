import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findSplit } from '../arrange/findSplit';
import {
  countPhrases,
  type Extent,
  findNeighbour,
  findNoteAt,
  getLanding,
  getSelectionSpan,
  getSpans,
  selectAround,
} from '../arrange/noteSelection';
import {
  changeGain,
  changeLength,
  changePitch,
  limitMove,
  moveNotes,
  type Recording,
  removeNotes,
  restoreNotes,
} from '../arrange/operations';
import {
  getNoteStart,
  type PlacedNote,
  placeNotes,
} from '../arrange/placedNotes';
import {
  type Boundaries,
  joinToPrevious,
  NO_CORRECTIONS,
  splitAt,
} from '../notes/boundaries';
import { useFinerNotes } from '../notes/useFinerNotes';
import { useNoteEvents } from '../notes/useNoteEvents';
import { usePlaybackPosition } from '../playback/usePlaybackPosition';
import { usePlaybackService } from '../playback/usePlaybackService';
import {
  SET_TRACK_BOUNDARIES,
  SET_TRACK_CLIPS,
  SET_TRACK_PITCH,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { type Clip, getClipEnd, isRendered } from '../tracks/clips';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import { useClips } from '../tracks/useClips';
import { useTrackService } from '../tracks/useTrackService';
import useMessage from '../../shared/message';
import { setSelectedNotes } from './selectedNotes';
import { useAudition } from './useAudition';

const GAIN_STEP_DB = 3;
/** Four of them double it. */
const LENGTH_STEP = 2 ** (1 / 4);
/** Off the beat and back on it. */
const MOVE_BEATS = 0.5;
const LEAD_IN_BEATS = 2;
const TAIL_BEATS = 1;
/** Of a long selection, only its beginning is played. */
const MAX_AUDITION_BEATS = 16;
/** Where no beat was found. */
const DEFAULT_BEAT_S = 0.5;
/** How many beats say how long one is. */
const NEARBY_BEATS = 8;
const MESSAGE_KEY = 'edit-notes';
const NO_NOTE = -1;

/**
 * A note that stays selected while the beam moves through others, or rests
 * where another one begins at the same time.
 */
type Pin = {
  eventStart: number;
  /** Where the note begins in the song. */
  start: number;
  /** Where the beam rests. */
  time: number;
};

type NoteEditingOptions = {
  track: Track;
  beats: readonly number[];
  extent: Extent;
  isAlone: boolean;
  onSeekTo: (time: number) => void;
};

/**
 * What the edit sheet shows and does (spec 013, N1 to N4). The selection
 * follows from where the beam is, and every edit is played.
 */
export function useNoteEditing({
  track,
  beats,
  extent,
  isAlone,
  onSeekTo,
}: NoteEditingOptions) {
  const { trackId, startTime: homeShift, duration = 0 } = track;
  const { width } = extent;
  const playback = usePlaybackService();
  const edit = useProjectEdit();
  const message = useMessage();
  const { isAuditioning, audition } = useAudition(onSeekTo);
  const { events, unit, analysis } = useNoteEvents(track);
  const isRefining = useFinerNotes(trackId, analysis?.melody);
  const clips = useClips(track);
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
    const isPinned = pin && (isAuditioning || pin.time === time);
    const note =
      (isPinned && findPinned(notes, pin)) || findNoteAt(notes, time);
    return note ? notes.indexOf(note) : NO_NOTE;
  });
  const current = notes[currentIndex] ?? null;
  const selected = useMemo(
    () => (current ? selectAround(notes, current, extent) : []),
    [notes, current, extent],
  );
  const spans = getSpans(selected, width, clips, recording);
  const isRemoved =
    width === 'track'
      ? clips.length === 0
      : selected.every((note) => note.isRemoved);

  const listen = (notes: PlacedNote[], note: PlacedNote | null) => {
    const time = playback.transportTime;
    const landing = note && width !== 'track' ? getLanding(notes, note) : time;
    const span =
      note && width !== 'track'
        ? getSelectionSpan(selectAround(notes, note, extent))
        : { start: time, end: Infinity };
    const beat = getBeatLength(beats, span.start);
    if (note) setPin(toPin(note, landing));
    audition({
      aloneTrackId: isAlone ? trackId : null,
      from: Math.max(0, span.start - LEAD_IN_BEATS * beat),
      to: Math.min(
        span.end + TAIL_BEATS * beat,
        span.start + MAX_AUDITION_BEATS * beat,
      ),
      landing,
    });
  };

  const semitones = track.pitchSemitones ?? ORIGINAL_PITCH;
  const isHeard = useIsHeard(trackId, clips, semitones);

  // Every edit is heard, and so is its undo, once its sound is there.
  const knownRef = useRef({ clips, notes, semitones });
  const listenRef = useRef(listen);
  listenRef.current = listen;
  useEffect(() => {
    if (!isHeard) return;
    const before = knownRef.current;
    knownRef.current = { clips, notes, semitones };
    if (before.clips === clips && before.semitones === semitones) return;
    const changed = findChanged(before.notes, notes);
    const isCurrent = changed.some(({ index }) => index === current?.index);
    const note = isCurrent ? current : (changed[0] ?? current);
    listenRef.current(notes, note);
  }, [clips, notes, current, semitones, isHeard]);

  useSelectedNotes({
    trackId,
    selected,
    whole: width === 'track' ? getClipsSpan(clips, recording) : null,
    isLit: isAuditioning || !playback.isPlaying,
    semitones,
  });

  const currentStart = current ? getNoteStart(current) : 0;
  /** `start` is where the current note then begins. */
  const editClips = (next: Clip[] | null, start = currentStart) => {
    const result = edit([[SET_TRACK_CLIPS, { trackId, clips: next }]]);
    if (!result.ok) {
      message(result.reason, { type: 'error', key: MESSAGE_KEY });
    } else if (result.changed && current) {
      const { transportTime: time } = playback;
      setPin({ eventStart: current.event.start, start, time });
    }
  };
  const home = (current?.event.start ?? 0) + homeShift;

  const editBoundaries = (next: Boundaries | null, refusal: string) => {
    if (!next) {
      message(refusal, { type: 'info', key: MESSAGE_KEY });
      return;
    }
    if (current) setPin(toPin(current, playback.transportTime));
    const result = edit([
      [SET_TRACK_BOUNDARIES, { trackId, boundaries: next }],
    ]);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
  };

  const changeVolume = (changeDb: number) =>
    editClips(changeGain(clips, spans, changeDb, recording));

  const shiftPitch = (step: -1 | 1) => {
    if (width !== 'track') {
      editClips(changePitch(clips, spans, step, recording));
      return;
    }
    // One render for all of it, and the same setting as in the effects sheet.
    const result = edit([
      [SET_TRACK_PITCH, { trackId, semitones: semitones + step }],
    ]);
    if (!result.ok) message(result.reason, { type: 'error', key: MESSAGE_KEY });
  };

  const changeDuration = (ratio: number) =>
    editClips(
      changeLength(
        clips,
        spans,
        ratio,
        recording,
        notes.map(({ from }) => from),
      ),
    );

  const move = (direction: -1 | 1) => {
    const start = current ? getNoteStart(current) : playback.transportTime;
    const step = direction * MOVE_BEATS * getBeatLength(beats, start);
    const moved = limitMove(clips, spans, step);
    if (moved === 0) {
      message('It is at the beginning already', {
        type: 'info',
        key: MESSAGE_KEY,
      });
      return;
    }
    const next = moveNotes(clips, spans, moved, recording);
    editClips(next, currentStart + moved);
  };

  const step = (direction: -1 | 1) => {
    const note = current && findNeighbour(notes, current, width, direction);
    if (!note) return;
    const landing = getLanding(notes, note);
    playback.pause();
    setPin(toPin(note, landing));
    onSeekTo(landing);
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

  const parts: readonly Part[] = width === 'track' ? clips : selected;
  return {
    unit,
    current,
    selected,
    isRemoved,
    isSearching: events === null || isRefining,
    isEditable: duration > 0 && (width === 'track' || current !== null),
    // A hit has no pitch, and no length that one could change.
    isTunable: unit !== null && unit !== 'hit',
    isRendering: !isHeard,
    gains: getValues(parts, ({ gainDb = 0 }) => gainDb),
    pitches:
      width === 'track'
        ? [semitones]
        : getValues(parts, ({ semitones = 0 }) => semitones),
    stretches: getValues(parts, ({ stretch = 1 }) => stretch),
    noteCount: events?.length ?? 0,
    phraseCount: countPhrases(notes),
    canStep: (direction: -1 | 1) =>
      current !== null &&
      findNeighbour(notes, current, width, direction) !== null,
    step,
    listen: () => listen(notes, current),
    remove: () => editClips(removeNotes(clips, spans, recording), home),
    restore: () => editClips(restoreNotes(clips, spans, recording), home),
    soften: () => changeVolume(-GAIN_STEP_DB),
    strengthen: () => changeVolume(GAIN_STEP_DB),
    lower: () => shiftPitch(-1),
    higher: () => shiftPitch(1),
    shorten: () => changeDuration(1 / LENGTH_STEP),
    lengthen: () => changeDuration(LENGTH_STEP),
    moveEarlier: () => move(-1),
    moveLater: () => move(1),
    split,
    join,
  };
}

type Span = { start: number; end: number };

type SelectedNotesOptions = {
  trackId: string;
  selected: PlacedNote[];
  /** Of the whole track, if that is selected. */
  whole: Span | null;
  isLit: boolean;
  semitones: number;
};

/** Tells the picture and the song strip. */
function useSelectedNotes({
  trackId,
  selected,
  whole,
  isLit,
  semitones,
}: SelectedNotesOptions): void {
  const { start: wholeStart, end: wholeEnd } = whole ?? {};
  useLayoutEffect(() => {
    const isWhole = wholeStart !== undefined && wholeEnd !== undefined;
    if (selected.length === 0 && !isWhole) {
      setSelectedNotes(null);
      return;
    }
    const { start, end } = isWhole
      ? { start: wholeStart, end: wholeEnd }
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
  }, [trackId, selected, wholeStart, wholeEnd, isLit, semitones]);
  useLayoutEffect(() => () => setSelectedNotes(null), []);
}

/** Whether what was asked for last is what plays. */
function useIsHeard(
  trackId: string,
  clips: Clip[],
  semitones: number,
): boolean {
  const { getPitchState, getPiecesState } = useTrackService();
  const pitch = getPitchState(trackId);
  const pieces = getPiecesState(trackId);
  const hasPitch =
    !pitch || pitch.status === 'failed' || pitch.sound?.semitones === semitones;
  const hasClips = pieces?.clips === clips || !clips.some(isRendered);
  return hasPitch && hasClips && pieces?.status !== 'rendering';
}

function toPin(note: PlacedNote, time: number): Pin {
  return { eventStart: note.event.start, start: getNoteStart(note), time };
}

/** An undo may have moved it back. Then it is still the same note. */
function findPinned(notes: PlacedNote[], pin: Pin): PlacedNote | null {
  const distance = (note: PlacedNote) =>
    Math.abs(getNoteStart(note) - pin.start);
  return (
    notes
      .filter(({ event }) => event.start === pin.eventStart)
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  );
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

type Part = Pick<Clip, 'gainDb' | 'semitones' | 'stretch'>;

function getValues(
  parts: readonly Part[],
  getValue: (part: Part) => number,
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

/** Around `time`, in seconds. */
function getBeatLength(beats: readonly number[], time: number): number {
  const next = beats.findIndex((beat) => beat > time);
  const last = next === -1 ? beats.length : next;
  const nearby = beats.slice(
    Math.max(0, last - NEARBY_BEATS),
    last + NEARBY_BEATS,
  );
  const lengths = nearby
    .slice(1)
    .map((beat, i) => beat - nearby[i])
    .sort((a, b) => a - b);
  return lengths[lengths.length >> 1] ?? DEFAULT_BEAT_S;
}
