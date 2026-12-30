// The edits of notes and of the arrangement that the agent can ask for (spec
// 013, decision 7). It names notes, phrases, beats and seconds, as the user
// does. Here they become clips, with the same functions as in the edit sheet.

import {
  getTiming,
  type Part,
  type Span,
  type Timing,
} from '../arrange/arrangeParts';
import {
  type ArrangedClips,
  copyTime,
  moveTime,
  removeTime,
  repeatTime,
} from '../arrange/arrangeSong';
import {
  clear,
  joinAt,
  placeSelection,
  repeatNotes,
  type Selection,
  selectRange,
} from '../arrange/arrangeTrack';
import {
  addFade,
  clearCurves,
  clearFades,
  copyTimeOfCurves,
  type FadeKind,
  getMixFadeSpan,
  getTrackFadeSpan,
  moveTimeOfCurves,
  placeCurves,
  removeTimeOfCurves,
  repeatCurves,
  repeatTimeOfCurves,
  stretchCurves,
} from '../arrange/curves';
import { getSelectionSpan, getSpans } from '../arrange/noteSelection';
import {
  changeGain,
  changeLength,
  changePitch,
  createId,
  limitMove,
  moveNotes,
  removeNotes,
  setEffect,
  tidy,
} from '../arrange/operations';
import { type PlacedNote } from '../arrange/placedNotes';
import { restoreInPlace } from '../arrange/restoreInPlace';
import {
  findNearestBeat,
  getBeatAt,
  getBeatLength,
  getMoveOnBeat,
  getPeriod,
} from '../arrange/songBeats';
import {
  type Clip,
  CLIP_EFFECTS,
  type ClipEffectId,
  MAX_CLIP_EFFECT,
  MAX_CLIP_GAIN_DB,
  MAX_STRETCH,
  MIN_CLIP_GAIN_DB,
  MIN_STRETCH,
} from '../tracks/clips';
import { MAX_SEMITONES } from '../tracks/pitch';
import { type TrackId } from '../tracks/types';
import type SongDraft from './SongDraft';
import type TrackNames from './TrackNames';

export const WHOLE_SONG = 'song';

/** Closer to a beat than this share of one, a time is meant to be on it. */
const SNAP_SHARE = 0.25;
const MAX_TIMES = 100;
const ROUNDING_S = 1e-3;

type Edit = Record<string, unknown>;

/** Why an edit cannot be done, in words for the model. */
class Refusal extends Error {}

/** What an edit is about, in one track. */
type Target = {
  kind: 'notes' | 'range' | 'track';
  span: Span;
  selection: Selection;
};

/** For an edit that is not about clips. */
const KEEP_CLIPS = Symbol('keep clips');

type TrackEdit = (context: {
  draft: SongDraft;
  trackId: TrackId;
  part: Part;
  target: Target;
  timing: Timing;
  edit: Edit;
}) => Clip[] | null | typeof KEEP_CLIPS;

type SongEdit = (context: {
  draft: SongDraft;
  parts: Part[];
  span: Span;
  timing: Timing;
  edit: Edit;
}) => ArrangedClips | typeof KEEP_CLIPS;

export function isArrangingEdit(type: unknown): boolean {
  return TRACK_EDITS.has(type);
}

/**
 * Leaves what comes of the edit in the draft. Returns the tracks it was about,
 * or the reason why it cannot be done.
 */
export function applyArrangingEdit(
  draft: SongDraft,
  edit: Edit,
  trackNames: TrackNames,
): TrackId[] | string {
  try {
    return edit.track === WHOLE_SONG
      ? editSong(draft, edit)
      : editTrack(draft, edit, trackNames);
  } catch (error) {
    if (error instanceof Refusal) return error.message;
    throw error;
  }
}

function editSong(draft: SongDraft, edit: Edit): TrackId[] {
  const arrange = SONG_EDITS.get(edit.type);
  if (!arrange) {
    throw new Refusal(`${edit.type} works on one track, not on the whole song`);
  }
  const trackIds = draft.tracks.map(({ trackId }) => trackId);
  for (const trackId of trackIds) checkLoaded(draft, trackId);
  const span = findSongSpan(draft, edit.what);
  const parts = trackIds.map((trackId) => draft.getPart(trackId));
  const timing = getTimingAt(draft, span.start);
  const arranged = arrange({ draft, parts, span, timing, edit });
  if (arranged !== KEEP_CLIPS) {
    trackIds.forEach((trackId, i) => draft.setClips(trackId, arranged[i]));
  }
  return trackIds;
}

function editTrack(
  draft: SongDraft,
  edit: Edit,
  trackNames: TrackNames,
): TrackId[] {
  const trackId = trackNames.getTrackId(edit.track);
  const isThere = draft.tracks.some((track) => track.trackId === trackId);
  if (trackId === undefined || !isThere) {
    throw new Refusal(`There is no track ${String(edit.track)}`);
  }
  checkLoaded(draft, trackId);
  const part = draft.getPart(trackId);
  const target = findTarget(draft, trackId, edit.what);
  const { notes } = target.selection;
  const isSilent = notes.length > 0 && notes.every((note) => note.isRemoved);
  if (isSilent && edit.type !== 'restore' && edit.type !== 'remove') {
    throw new Refusal('That was removed. Restore it first');
  }
  const timing = getTimingAt(draft, target.span.start);
  const change = TRACK_EDITS.get(edit.type)!;
  const clips = change({ draft, trackId, part, target, timing, edit });
  if (clips !== KEEP_CLIPS) draft.setClips(trackId, clips);
  return [trackId];
}

const TRACK_EDITS = new Map<unknown, TrackEdit>([
  [
    'remove',
    ({ draft, trackId, part, target, timing }) => {
      const { kind, selection } = target;
      draft.changeCurves(trackId, (curves) => clearCurves(curves, target.span));
      if (kind !== 'range') {
        return removeNotes(part.clips, selection.spans, part.recording);
      }
      const span = fromTheBeginning(draft, target.span);
      return tidy(clear(part, span, timing, createId), part.recording);
    },
  ],
  [
    'restore',
    ({ part, target: { kind, span, selection } }) => {
      if (kind !== 'range' || selection.notes.length > 0) {
        return restoreInPlace(part, selection, kind === 'track');
      }
      // Without notes to go by, it is what was recorded at that time.
      const { duration, homeShift: shift } = part.recording;
      const from = Math.max(0, span.start - shift);
      const to = Math.min(duration, span.end - shift);
      if (to <= from) throw new Refusal('Nothing was recorded there');
      const recorded = { shift, stretch: 1, from, to, isRemoved: true };
      return restoreInPlace(part, { notes: [], spans: [recorded] }, true);
    },
  ],
  ['repeat', repeatInTrack],
  ['move', moveInTrack],
  [
    'change_volume',
    ({ part, target, edit }) => {
      refuseWholeTrack(target, 'set_volume');
      const most = MAX_CLIP_GAIN_DB - MIN_CLIP_GAIN_DB;
      const decibels = readNumber(edit, 'decibels', -most, most);
      const { spans } = target.selection;
      return changeGain(part.clips, spans, decibels, part.recording);
    },
  ],
  [
    'change_pitch',
    ({ draft, trackId, part, target, edit }) => {
      refuseWholeTrack(target, 'set_pitch');
      refuseHits(draft, trackId, 'pitch');
      const semitones = readNumber(
        edit,
        'semitones',
        -MAX_SEMITONES,
        MAX_SEMITONES,
      );
      if (!Number.isInteger(semitones)) {
        throw new Refusal('semitones must be a whole number');
      }
      const { spans } = target.selection;
      return changePitch(part.clips, spans, semitones, part.recording);
    },
  ],
  [
    'change_length',
    ({ draft, trackId, part, target, edit }) => {
      if (target.kind === 'track') {
        throw new Refusal('The length of a whole track cannot be changed');
      }
      refuseHits(draft, trackId, 'length');
      const factor = readNumber(edit, 'factor', MIN_STRETCH, MAX_STRETCH);
      const beginnings = part.notes.map(({ from }) => from);
      draft.changeCurves(trackId, (curves) =>
        stretchCurves(curves, target.span, factor),
      );
      const { spans } = target.selection;
      return changeLength(
        part.clips,
        spans,
        factor,
        part.recording,
        beginnings,
      );
    },
  ],
  [
    'set_part_effect',
    ({ part, target, edit }) => {
      refuseWholeTrack(target, 'set_effect');
      const { effectId, amount } = readEffect(edit);
      const { spans } = target.selection;
      if (spans.length === 0) throw new Refusal('It is silent there');
      return setEffect(part.clips, spans, effectId, amount, part.recording);
    },
  ],
  [
    'fade',
    ({ draft, trackId, part, target, timing, edit }) => {
      const kind = readFadeKind(edit);
      const setting = target.kind === 'track' ? 'volume' : 'partVolume';
      const span = getTrackFadeSpan(part, target.span, timing);
      draft.changeCurves(trackId, (curves) =>
        addFade(curves, setting, span, kind),
      );
      return KEEP_CLIPS;
    },
  ],
  [
    'unfade',
    ({ draft, trackId, target }) => {
      const { curves = null } = draft.getTrack(trackId);
      const rest = clearFades(curves, target.span, null);
      if (rest === curves) throw new Refusal('There is no fade there');
      draft.changeCurves(trackId, () => rest);
      return KEEP_CLIPS;
    },
  ],
]);

const SONG_EDITS = new Map<unknown, SongEdit>([
  [
    'remove',
    ({ draft, parts, span, timing }) => {
      const removed = fromTheBeginning(draft, span);
      draft.changeAllCurves((curves) => removeTimeOfCurves(curves, removed));
      return removeTime(parts, removed, timing);
    },
  ],
  [
    'repeat',
    ({ draft, parts, span, timing, edit }) => {
      if (typeof edit.times !== 'number') {
        throw new Refusal('For the song, "times" has to say how often');
      }
      const times = readTimes(edit);
      draft.changeAllCurves((curves) =>
        repeatTimeOfCurves(curves, span, times),
      );
      return repeatTime(parts, span, times, timing);
    },
  ],
  [
    'move',
    ({ draft, parts, span, timing, edit }) => {
      const { isLater, value } = readPlace(draft, edit.to, span.start);
      if (edit.copy === true) {
        const at = isLater ? span.start + value : value;
        const to = limitToSong(draft, at);
        draft.changeAllCurves((curves) => copyTimeOfCurves(curves, span, to));
        return copyTime(parts, span, to, timing);
      }
      // Counted before it is taken out. So what goes later makes room for what
      // was after it.
      const asked = isLater
        ? (value > 0 ? span.end : span.start) + value
        : value;
      const to = limitToSong(draft, asked);
      if (to >= span.start - ROUNDING_S && to <= span.end + ROUNDING_S) {
        throw new Refusal('It is there already');
      }
      draft.changeAllCurves((curves) => moveTimeOfCurves(curves, span, to));
      return moveTime(parts, span, to, timing);
    },
  ],
  [
    'set_part_effect',
    ({ parts, span, timing, edit }) => {
      if (isObject(edit.what) && edit.what.type === 'everything') {
        throw new Refusal('For the whole song, use set_effect');
      }
      const { effectId, amount } = readEffect(edit);
      return parts.map((part) => {
        const { spans } = selectRange(part, span, timing);
        return setEffect(part.clips, spans, effectId, amount, part.recording);
      });
    },
  ],
  [
    'fade',
    ({ draft, span, edit }) => {
      const faded = getMixFadeSpan(span, draft.end);
      draft.changeMixCurves((curves) =>
        addFade(curves, 'volume', faded, readFadeKind(edit)),
      );
      return KEEP_CLIPS;
    },
  ],
  [
    'unfade',
    ({ draft, span }) => {
      const rest = clearFades(draft.mixCurves, span, null);
      if (rest === draft.mixCurves) {
        throw new Refusal('The mix has no fade there');
      }
      draft.changeMixCurves(() => rest);
      return KEEP_CLIPS;
    },
  ],
]);

function repeatInTrack({
  draft,
  trackId,
  part,
  target,
  timing,
  edit,
}: Parameters<TrackEdit>[0]): Clip[] | null {
  const { kind, span, selection } = target;
  if (selection.spans.length === 0) throw new Refusal('It is silent there');
  const { start } = span;
  const seconds = span.end - start;
  const isCounted = kind === 'range' || draft.beats.length < 2;
  const stepBeats = selection.notes.length === 1 ? 0.5 : 1;
  const length = isCounted
    ? seconds
    : getPeriod(draft.beats, start, seconds, stepBeats);
  const repeatFades = (times: number) =>
    draft.changeCurves(trackId, (curves) =>
      repeatCurves(curves, { start, end: start + length }, length, times),
    );
  if (typeof edit.times === 'number') {
    const times = readTimes(edit);
    repeatFades(times);
    return repeatNotes(part, selection, { start, length }, times, timing);
  }

  if (typeof edit.until_second !== 'number') {
    throw new Refusal('Either "times" or "until_second" has to be a number');
  }
  const until = edit.until_second;
  const times = Math.ceil((until - start - length) / length - ROUNDING_S);
  if (times < 1) throw new Refusal('until_second is before the first copy');
  repeatFades(times);
  const clips = repeatNotes(part, selection, { start, length }, times, timing);
  const repeated = draft.getPartWith(trackId, clips);
  return joinAt(repeated, part, until, timing);
}

function moveInTrack({
  draft,
  trackId,
  part,
  target,
  timing,
  edit,
}: Parameters<TrackEdit>[0]): Clip[] | null {
  const { kind, span, selection } = target;
  if (selection.spans.length === 0) throw new Refusal('It is silent there');
  const { isLater, isOnBeat, value } = readPlace(draft, edit.to, span.start);
  const isCopy = edit.copy === true;
  if (isLater && !isCopy) {
    const moved = limitMove(part.clips, selection.spans, value);
    if (Math.abs(moved) < ROUNDING_S) {
      throw new Refusal('It is there already');
    }
    const place = { shift: moved, isCopy, isAdded: true };
    draft.changeCurves(trackId, (curves) => placeCurves(curves, span, place));
    return moveNotes(part.clips, selection.spans, moved, part.recording);
  }
  // On a beat, a note keeps its place within it.
  const isNote = kind !== 'range' && isOnBeat;
  const anchor = isNote
    ? (findNearestBeat(draft.beats, span.start) ?? span.start)
    : span.start;
  const options = {
    shift: isLater ? value : value - anchor,
    isCopy,
    // A single note joins what is there, more take its place.
    isAdded: kind === 'notes' && selection.notes.length === 1,
  };
  draft.changeCurves(trackId, (curves) => placeCurves(curves, span, options));
  return placeSelection(part, selection, options, timing);
}

function findTarget(draft: SongDraft, trackId: TrackId, what: unknown): Target {
  if (!isObject(what)) throw new Refusal('"what" must be an object');
  const part = draft.getPart(trackId);
  if (what.type === 'everything') return toWholeTrack(draft, trackId);
  if (what.type === 'notes') return toNotes(findNotes(draft, trackId, what));
  if (what.type === 'phrase') return toNotes(findPhrase(draft, trackId, what));
  if (what.type === 'selection') {
    const selection = getSelection(draft);
    if (selection.kind !== 'song' && selection.trackId === trackId) {
      return selection.kind === 'track'
        ? toWholeTrack(draft, trackId)
        : toNotes(selection.notes);
    }
    return toRange(draft, part, selection.span);
  }
  return toRange(draft, part, readSpan(draft, what));
}

function findSongSpan(draft: SongDraft, what: unknown): Span {
  if (!isObject(what)) throw new Refusal('"what" must be an object');
  if (what.type === 'notes' || what.type === 'phrase') {
    throw new Refusal('Notes and phrases belong to one track, so name it');
  }
  if (what.type === 'everything') return { start: 0, end: draft.end };
  return what.type === 'selection'
    ? getSelection(draft).span
    : readSpan(draft, what);
}

function toWholeTrack(draft: SongDraft, trackId: TrackId): Target {
  const { clips, notes, recording } = draft.getPart(trackId);
  const spans = getSpans([], 'all', clips, recording);
  const span = draft.getTrackSpan(trackId);
  return { kind: 'track', span, selection: { notes, spans } };
}

function toNotes(notes: PlacedNote[]): Target {
  const selection = { notes, spans: notes };
  return { kind: 'notes', span: getSelectionSpan(notes), selection };
}

function toRange(draft: SongDraft, part: Part, span: Span): Target {
  const timing = getTimingAt(draft, span.start);
  return { kind: 'range', span, selection: selectRange(part, span, timing) };
}

function getSelection(draft: SongDraft) {
  const selection = draft.getSelection();
  if (!selection) throw new Refusal('Nothing is selected');
  return selection;
}

function findNotes(
  draft: SongDraft,
  trackId: TrackId,
  { numbers }: Edit,
): PlacedNote[] {
  const placed = getKnownNotes(draft, trackId);
  if (!Array.isArray(numbers) || numbers.length === 0) {
    throw new Refusal('"numbers" must be a list of numbers');
  }
  const missing = numbers.find((number) => !placed[number - 1]);
  if (missing !== undefined) {
    throw new Refusal(
      `There is no ${draft.getUnit(trackId)} ${String(missing)}, ` +
        `only 1 to ${placed.length}`,
    );
  }
  return placed.filter((_, i) => numbers.includes(i + 1));
}

function findPhrase(
  draft: SongDraft,
  trackId: TrackId,
  { number }: Edit,
): PlacedNote[] {
  const placed = getKnownNotes(draft, trackId);
  const notes = placed.filter(({ phrase }) => phrase + 1 === number);
  if (notes.length === 0) {
    const last = (placed.at(-1)?.phrase ?? -1) + 1;
    throw new Refusal(
      `There is no phrase ${String(number)}, only 1 to ${last}`,
    );
  }
  return notes;
}

function getKnownNotes(
  draft: SongDraft,
  trackId: TrackId,
): readonly PlacedNote[] {
  if (!draft.areNotesKnown(trackId)) {
    throw new Refusal(
      'The notes of this track are not known yet. Seconds and beats work',
    );
  }
  return draft.getPart(trackId).notes;
}

function readSpan(draft: SongDraft, { type, from, to }: Edit): Span {
  if (type !== 'seconds' && type !== 'beats') {
    throw new Refusal(`"what" cannot be ${String(type)}`);
  }
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    throw new Refusal('"from" and "to" must be numbers');
  }
  const read = type === 'beats' ? readBeat : readSecond;
  const start = read(draft, from as number);
  const end = Math.min(draft.end, read(draft, to as number));
  if (start >= draft.end) {
    throw new Refusal(`The song ends at ${draft.end.toFixed(1)} seconds`);
  }
  if (end <= start) throw new Refusal('"to" must be after "from"');
  return { start, end };
}

type Place = { isLater: boolean; isOnBeat: boolean; value: number };

/** `value` is a time of the song, or how much later than `start`. */
function readPlace(draft: SongDraft, to: unknown, start: number): Place {
  if (!isObject(to) || !Number.isFinite(to.value)) {
    throw new Refusal('"to" must have a number as its value');
  }
  const value = to.value as number;
  switch (to.type) {
    case 'second':
      return {
        isLater: false,
        isOnBeat: false,
        value: readSecond(draft, value),
      };
    case 'beat':
      return { isLater: false, isOnBeat: true, value: readBeat(draft, value) };
    case 'seconds_later':
      return { isLater: true, isOnBeat: false, value };
    case 'beats_later':
      return {
        isLater: true,
        isOnBeat: true,
        value: getMoveOnBeat(draft.beats, start, 2 * value),
      };
    default:
      throw new Refusal(`"to" cannot be ${String(to.type)}`);
  }
}

/** Beats are counted from 1. After the last one comes the end of the song. */
function readBeat({ beats }: SongDraft, number: number): number {
  if (beats.length < 2) {
    throw new Refusal('The beat of this song is not known. Use seconds');
  }
  if (number < 1 || number > beats.length) {
    const count = beats.length - 1;
    throw new Refusal(
      `The song has ${count} beats, so they go from 1 to ${count + 1}, ` +
        'where it ends',
    );
  }
  return getBeatAt(beats, number - 1);
}

function readSecond({ beats, end }: SongDraft, time: number): number {
  if (time < 0) throw new Refusal('The song begins at 0 seconds');
  if (time === 0 || time >= end) return time;
  const beat = findNearestBeat(beats, time) ?? time;
  const isClose =
    Math.abs(beat - time) < SNAP_SHARE * getBeatLength(beats, time);
  return isClose ? beat : time;
}

function readTimes(edit: Edit): number {
  const times = readNumber(edit, 'times', 1, MAX_TIMES);
  if (!Number.isInteger(times)) {
    throw new Refusal('times must be a whole number');
  }
  return times;
}

function readNumber(
  edit: Edit,
  name: string,
  min: number,
  max: number,
): number {
  const value = edit[name];
  if (typeof value === 'number' && value >= min && value <= max) return value;
  throw new Refusal(`${name} must be a number from ${min} to ${max}`);
}

function readEffect(edit: Edit): { effectId: ClipEffectId; amount: number } {
  const effectId = CLIP_EFFECTS.find((id) => id === edit.effect);
  if (!effectId) {
    throw new Refusal(`effect must be one of: ${CLIP_EFFECTS.join(', ')}`);
  }
  return { effectId, amount: readNumber(edit, 'amount', 0, MAX_CLIP_EFFECT) };
}

function readFadeKind({ direction }: Edit): FadeKind {
  if (direction === 'in' || direction === 'out') return direction;
  throw new Refusal('direction must be "in" or "out"');
}

/** Nothing worth keeping is before the first beat. */
function fromTheBeginning({ beats }: SongDraft, span: Span): Span {
  const isFirst = span.start <= (beats[0] ?? 0) + ROUNDING_S;
  return isFirst ? { ...span, start: 0 } : span;
}

function limitToSong({ end }: SongDraft, time: number): number {
  return Math.min(end, Math.max(0, time));
}

function getTimingAt({ beats }: SongDraft, time: number): Timing {
  return getTiming(getBeatLength(beats, time), true);
}

function checkLoaded(draft: SongDraft, trackId: TrackId): void {
  if (draft.getTrack(trackId).duration === undefined) {
    throw new Refusal('The tracks are still loading');
  }
}

function refuseWholeTrack({ kind }: Target, better: string): void {
  if (kind === 'track') {
    throw new Refusal(`For a whole track, use ${better}`);
  }
}

function refuseHits(draft: SongDraft, trackId: TrackId, name: string): void {
  if (draft.getUnit(trackId) === 'hit') {
    throw new Refusal(`The hits of a drum have no ${name} to change`);
  }
}

function isObject(value: unknown): value is Edit {
  return typeof value === 'object' && value !== null;
}
