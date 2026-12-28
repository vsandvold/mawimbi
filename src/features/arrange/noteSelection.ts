// What is selected, and what is next to it (spec 013, N1 and N2). Always
// worked out from the note at the beam, never kept.

import { type Clip, getPlacement, type Placement } from '../tracks/clips';
import { getCut, type Span, type Timing } from './arrangeParts';
import { type Recording } from './operations';
import {
  getNoteEnd,
  getNoteStart,
  type NoteSpan,
  type PlacedNote,
} from './placedNotes';

/** Of one track. */
export type TrackWidth = 'note' | 'phrase' | 'section' | 'track';
/** Or of all of them. */
export type SelectionWidth = TrackWidth | 'song';

export type Extent = {
  width: TrackWidth;
  /** Phrases in a section. */
  phrases: number;
};

/** A time that was set to where a note begins must find that note. */
const ROUNDING_S = 1e-4;
/** Where the beam rests in a note: it is struck, and its pitch is seen. */
const LANDING_S = 0.25;
const LANDING_SHARE = 0.8;
const BEFORE_NEXT_S = 0.01;

/** The last note that has begun at `time`, or the first if none has. */
export function findNoteAt(
  notes: readonly PlacedNote[],
  time: number,
): PlacedNote | null {
  const begun = notes.filter((note) => getNoteStart(note) <= time + ROUNDING_S);
  return begun.at(-1) ?? notes[0] ?? null;
}

/** Finds a note again after an edit: it may be elsewhere, or there twice. */
export type NoteAddress = {
  /** In the recording. */
  eventStart: number;
  /** In the song, when it was seen last. */
  start: number;
};

export function getAddress(note: PlacedNote): NoteAddress {
  return { eventStart: note.event.start, start: getNoteStart(note) };
}

export function findNoteAgain(
  notes: readonly PlacedNote[],
  { eventStart, start }: NoteAddress,
): PlacedNote | null {
  const distance = (note: PlacedNote) => Math.abs(getNoteStart(note) - start);
  return (
    notes
      .filter(({ event }) => event.start === eventStart)
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  );
}

export function selectAround(
  notes: readonly PlacedNote[],
  current: PlacedNote,
  { width, phrases }: Extent,
): PlacedNote[] {
  if (width === 'note') return [current];
  if (width === 'track') return [...notes];
  const first = current.phrase;
  const last = width === 'phrase' ? first : first + phrases - 1;
  return notes.filter(({ phrase }) => phrase >= first && phrase <= last);
}

/** Those that a cut on both beats would leave between them. */
export function selectBetween(
  notes: readonly PlacedNote[],
  { start, end }: Span,
  timing: Timing,
): PlacedNote[] {
  const from = getCut(notes, start, timing);
  const to = getCut(notes, end, timing);
  return notes.filter((note) => {
    const time = getNoteStart(note);
    // A cut at the very beginning has no room before the first note.
    return (from === 0 || time > from) && time <= to;
  });
}

/** Where ‹ and › go: to the next note, or to the first one of a phrase. */
export function findNeighbour(
  notes: readonly PlacedNote[],
  current: PlacedNote,
  width: TrackWidth,
  step: -1 | 1,
): PlacedNote | null {
  if (width === 'track') return null;
  if (width === 'note') return notes[notes.indexOf(current) + step] ?? null;
  const target = current.phrase + step;
  return notes.find(({ phrase }) => phrase === target) ?? null;
}

/** Where the beam stops to show a note, in the song. */
export function getLanding(
  notes: readonly PlacedNote[],
  note: PlacedNote,
): number {
  const start = getNoteStart(note);
  const next = notes
    .map(getNoteStart)
    .find((other) => other > start + ROUNDING_S);
  const inside = Math.min(
    LANDING_S,
    LANDING_SHARE * (getNoteEnd(note) - start),
  );
  const latest = (next ?? Infinity) - BEFORE_NEXT_S;
  return Math.max(start, Math.min(start + inside, latest));
}

/**
 * What an edit of the selection is about. That of the whole track includes what
 * comes before its first note, and works without knowing any note.
 */
export function getSpans(
  selected: readonly PlacedNote[],
  width: TrackWidth,
  clips: readonly Clip[],
  { duration, homeShift }: Recording,
): readonly NoteSpan[] {
  if (width !== 'track') return selected;
  const placements: Placement[] = [
    { shift: homeShift, stretch: 1 },
    ...clips.map(getPlacement),
  ];
  return placements.map((placement) => ({
    ...placement,
    from: 0,
    to: duration,
  }));
}

/** From the first beginning to the last end, in the song. */
export function getSelectionSpan(selected: readonly PlacedNote[]): {
  start: number;
  end: number;
} {
  return {
    start: Math.min(...selected.map(getNoteStart)),
    end: Math.max(...selected.map(getNoteEnd)),
  };
}

export function countPhrases(notes: readonly PlacedNote[]): number {
  return 1 + Math.max(-1, ...notes.map(({ phrase }) => phrase));
}
