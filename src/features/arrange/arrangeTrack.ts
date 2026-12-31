// What one does to a part of a single track (spec 013, decision 3). All else
// stays in its place, so the track keeps in time with the band.

import { type Clip, getClipEnd, getPlacement } from '../tracks/clips';
import {
  getCut,
  layOut,
  type Part,
  type Span,
  type Timing,
  WHOLE_NOTE_BEATS,
} from './arrangeParts';
import { selectBetween } from './noteSelection';
import { createId, cutAtSpans, type NewId, tidy } from './operations';
import {
  createPieceTest,
  getNoteEnd,
  getNoteStart,
  type NoteSpan,
  type PlacedNote,
} from './placedNotes';

/** What is selected in a track: its notes, and what belongs to them. */
export type Selection = {
  notes: readonly PlacedNote[];
  spans: readonly NoteSpan[];
};

/**
 * Lays copies after the selection, `length` apart, in place of what is there.
 * `start` is where that length is counted from.
 */
export function repeatNotes(
  part: Part,
  selection: Selection,
  { start, length }: { start: number; length: number },
  times: number,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const taken = take(part, selection, newId);
  const end = start + length;
  // What is selected can end before the next beat, and something else begin.
  const next = findNextNote(part, selection);
  const target = { start: Math.min(end, next), end: end + times * length };
  const exact = { ...timing, snap: 0 };
  const copies = Array.from({ length: times }, (_, i) => {
    const at = (i + 1) * length;
    const all = { start: 0, end, at, ringBeats: WHOLE_NOTE_BEATS };
    return withNewIds(layOut(taken, [all], exact, newId), newId);
  });
  const rest = clear(part, target, timing, newId);
  return tidy([...rest, ...copies.flat()], part.recording);
}

/** `before` up to `time`, and `after` from then on. */
export function joinAt(
  before: Part,
  after: Part,
  time: number,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const first = { start: 0, end: time, at: 0 };
  const second = { start: time, end: Infinity, at: time };
  const clips = [
    ...layOut(before, [first], timing, newId),
    ...withNewIds(layOut(after, [second], timing, newId), newId),
  ];
  return tidy(clips, before.recording);
}

/**
 * The notes that begin between two times. Where none does, or none is known,
 * it is the sound between them.
 */
export function selectRange(part: Part, span: Span, timing: Timing): Selection {
  const notes = selectBetween(part.notes, span, timing);
  if (notes.length > 0) return { notes, spans: notes };
  const start = getCut(part.notes, span.start, timing);
  const end = getCut(part.notes, span.end, timing);
  const spans = part.clips.flatMap((clip) => {
    const { shift, stretch } = getPlacement(clip);
    const from = (Math.max(start, clip.start) - shift) / stretch;
    const to = (Math.min(end, getClipEnd(clip)) - shift) / stretch;
    return to > from ? [{ shift, stretch, from, to }] : [];
  });
  return { notes, spans };
}

type PlaceOptions = {
  /** How much later, in seconds. */
  shift: number;
  isCopy: boolean;
  /** Joins what is there. Otherwise, that gives way. */
  isAdded: boolean;
};

export function placeSelection(
  part: Part,
  selection: Selection,
  { shift, isCopy, isAdded }: PlaceOptions,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const taken = take(part, selection, newId);
  if (taken.clips.length === 0) return tidy([...part.clips], part.recording);
  const start = Math.min(...taken.clips.map((clip) => clip.start));
  const moved = Math.max(shift, -start);
  const placed = taken.clips.map((clip) => ({
    ...clip,
    start: clip.start + moved,
  }));
  const rest = isCopy ? part : leave(part, selection, newId);
  const { start: from, end } = getHeard(taken);
  const target = { start: from + moved, end: end + moved };
  const others = isAdded
    ? rest.clips
    : clear(rest, target, { ...timing, snap: 0 }, newId);
  return tidy([...others, ...withNewIds(placed, newId)], part.recording);
}

/** What was copied, and the track as it was then. */
export type Copied = { part: Part; selection: Selection };

type PastePlace = {
  /** How much later than where it was copied, in seconds. */
  shift: number;
  /** Joins what is there. Otherwise, that gives way. */
  isAdded: boolean;
  /** To go on in time right after this selection, up to `end`. */
  after?: { selection: Selection; start: number; end: number };
};

/** The track can have changed since, also where it was copied from. */
export function pasteSelection(
  part: Part,
  copied: Copied,
  { shift, isAdded, after }: PastePlace,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const taken = take(copied.part, copied.selection, newId);
  if (taken.clips.length === 0) return tidy([...part.clips], part.recording);
  const exact = { ...timing, snap: 0 };
  if (!after) {
    const { start, end } = getHeard(taken);
    const target = { start: start + shift, end: end + shift };
    const others = isAdded ? part.clips : clear(part, target, exact, newId);
    const pasted = taken.clips.map((clip) => ({
      ...clip,
      start: clip.start + shift,
    }));
    return tidy([...others, ...withNewIds(pasted, newId)], part.recording);
  }
  // What is selected can end before the next beat, and something else begin.
  const next = findNextNote(part, after.selection);
  const target = { start: Math.min(after.start, next), end: after.end };
  const all = {
    start: 0,
    end: after.end - shift,
    at: shift,
    ringBeats: WHOLE_NOTE_BEATS,
  };
  const pasted = withNewIds(layOut(taken, [all], exact, newId), newId);
  const rest = clear(part, target, timing, newId);
  return tidy([...rest, ...pasted], part.recording);
}

/**
 * Lets the track begin at `time`. If it begins later, what was cut off there
 * comes back, as far as there is a recording.
 */
export function trimStart(
  part: Part,
  time: number,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const first = findFirst(part.clips);
  if (!first || first.start < getCut(part.notes, time, timing)) {
    const rest = { start: time, end: Infinity, at: time };
    return tidy(layOut(part, [rest], timing, newId), part.recording);
  }
  const { stretch = 1, offset } = first;
  const added = Math.min(offset, (first.start - Math.max(0, time)) / stretch);
  const longer = {
    ...first,
    start: first.start - added * stretch,
    offset: offset - added,
    length: first.length + added,
  };
  return replaceClip(part, first, longer);
}

/** Lets it end there, or brings back what was cut off at the end. */
export function trimEnd(
  part: Part,
  time: number,
  timing: Timing,
  newId: NewId = createId,
): Clip[] | null {
  const last = findLast(part.clips);
  if (!last || getClipEnd(last) > getCut(part.notes, time, timing)) {
    const rest = { start: 0, end: time, at: 0 };
    return tidy(layOut(part, [rest], timing, newId), part.recording);
  }
  const { stretch = 1, offset, length } = last;
  const added = Math.min(
    part.recording.duration - offset - length,
    (time - getClipEnd(last)) / stretch,
  );
  return replaceClip(part, last, { ...last, length: length + added });
}

/** The selection as a track of its own. */
function take(part: Part, { notes, spans }: Selection, newId: NewId): Part {
  const clips = cutAtSpans(part.clips, spans, newId).filter(
    createPieceTest(spans),
  );
  return { ...part, clips, notes: notes.filter((note) => !note.isRemoved) };
}

function leave(part: Part, { notes, spans }: Selection, newId: NewId): Part {
  const isPiece = createPieceTest(spans);
  const clips = cutAtSpans(part.clips, spans, newId).filter(
    (clip) => !isPiece(clip),
  );
  const taken = new Set(notes);
  const isLeft = (note: PlacedNote) => !taken.has(note);
  return { ...part, clips, notes: part.notes.filter(isLeft) };
}

/** Without what begins in the span. Not tidy yet. */
export function clear(
  part: Part,
  { start, end }: Span,
  timing: Timing,
  newId: NewId,
): Clip[] {
  const rest = [
    { start: 0, end: start, at: 0 },
    { start: end, end: Infinity, at: end },
  ];
  return layOut(part, rest, timing, newId);
}

/** From the first note to the end of the last, or of the clips without any. */
function getHeard({ clips, notes }: Part): Span {
  if (notes.length === 0) {
    return {
      start: Math.min(...clips.map(({ start }) => start)),
      end: Math.max(...clips.map(getClipEnd)),
    };
  }
  return {
    start: Math.min(...notes.map(getNoteStart)),
    end: Math.max(...notes.map(getNoteEnd)),
  };
}

function findNextNote({ notes }: Part, selection: Selection): number {
  const selected = new Set(selection.notes.filter((note) => !note.isRemoved));
  const last = Math.max(...[...selected].map(getNoteStart));
  const next = notes.find(
    (note) =>
      !note.isRemoved && !selected.has(note) && getNoteStart(note) > last,
  );
  return next && selected.size > 0 ? getNoteStart(next) : Infinity;
}

function findFirst(clips: readonly Clip[]): Clip | null {
  return clips.reduce<Clip | null>(
    (first, clip) => (first && first.start <= clip.start ? first : clip),
    null,
  );
}

function findLast(clips: readonly Clip[]): Clip | null {
  return clips.reduce<Clip | null>(
    (last, clip) =>
      last && getClipEnd(last) >= getClipEnd(clip) ? last : clip,
    null,
  );
}

function replaceClip(part: Part, before: Clip, after: Clip): Clip[] | null {
  const clips = part.clips.map((clip) => (clip === before ? after : clip));
  return tidy(clips, part.recording);
}

function withNewIds(clips: Clip[], newId: NewId): Clip[] {
  return clips.map((clip) => ({ ...clip, id: newId() }));
}
