// How a song is divided into the parts that one can select, and which kind of
// them the picture shows (spec 014, decisions 1 and 2).

import { type Span } from '../arrange/arrangeParts';
import {
  getLanding,
  getSelectionSpan,
  type TrackWidth,
} from '../arrange/noteSelection';
import { getNoteStart, type PlacedNote } from '../arrange/placedNotes';
import {
  type BeatSpan,
  DEFAULT_BEAT_S,
  getBeatAt,
  getBeatPosition,
} from '../arrange/songBeats';
import { type EventUnit } from '../tracks/eventUnit';

/** How much is selected. `beats` are those of a section. */
export type Extent = { width: TrackWidth; beats: number };

/** Where sections begin: every so many beats from `shift` on. */
export type Grid = { beats: readonly number[]; shift: number };

export type TrackPart = Span & {
  notes: PlacedNote[];
  /** The first and the last phrase in it, from 0. Of a note, nothing. */
  first: number;
  last: number;
  /** The beats that it was cut at, if it has no phrases that one hears. */
  counted: BeatSpan | null;
};

/** Zoomed further out, a section is twice as long, and then again. */
export const SECTION_BEATS = 16;
const SECTION_SIZES: readonly number[] = [16, 32, 64];
/** Of what goes on without a pause. */
const COUNTED_PHRASE_BEATS = 8;
/** Without a beat, a section has a phrase for every so many beats. */
const BEATS_PER_PHRASE = 4;
/** Of a beat. What begins this much ahead of a section belongs to it. */
const EARLY_SHARE = 0.25;
/** A part rests with its end at the beam, so that all of it was heard. */
const BEFORE_END_S = 0.04;
const ROUNDING_S = 1e-4;
/** An edit can move the beats by a few ms. */
const EARLY_S = 0.02;

/**
 * Those that `placeNotes` found. A track that goes on without a pause, as drums
 * do, has none that one hears, and is counted in beats instead.
 */
export function getPhrases(
  notes: readonly PlacedNote[],
  unit: EventUnit | null,
  grid: Grid,
): TrackPart[] {
  const hasBeat = grid.beats.length > 1;
  const found =
    unit === 'hit' && hasBeat
      ? [[...notes]]
      : groupBy(notes, ({ phrase }) => phrase);
  const pieces = found.flatMap((phrase) =>
    hasBeat && (unit === 'hit' || isEndless(phrase, grid.beats))
      ? cutOnBeat(phrase, grid)
      : [toPart(phrase)],
  );
  return pieces.map((piece, i) => ({ ...piece, first: i, last: i }));
}

/** Each has the phrases that begin in it, so none is cut. */
export function getSections(
  phrases: readonly TrackPart[],
  { beats, shift }: Grid,
  size: number,
): TrackPart[] {
  const hasBeat = beats.length > 1;
  const getSection = ({ start, first, counted }: TrackPart) => {
    const position = hasBeat
      ? getBeatPosition(beats, counted?.start ?? start) + EARLY_SHARE
      : first * BEATS_PER_PHRASE;
    return Math.floor((position - shift) / size);
  };
  return groupBy(phrases, getSection).map((group) => {
    const notes = group.flatMap((phrase) => phrase.notes);
    const [{ first, counted }] = group;
    const { last, counted: lastCounted } = group.at(-1)!;
    return {
      ...toPart(notes),
      first,
      last,
      counted:
        counted && lastCounted
          ? toBeatSpan(beats, counted.start, lastCounted.end)
          : null,
    };
  });
}

/** All parts of one kind, in the order of the song. */
export function getTrackParts(
  notes: PlacedNote[],
  phrases: TrackPart[],
  { width, beats: size }: Extent,
  grid: Grid,
): TrackPart[] {
  switch (width) {
    case 'note':
      return notes.map((note) => toPart([note]));
    case 'phrase':
      return phrases;
    case 'section':
      return getSections(phrases, grid, size);
    case 'all':
      return notes.length === 0
        ? []
        : [{ ...toPart(notes), first: 0, last: phrases.length - 1 }];
  }
}

/** Of all tracks. The first and the last one can be shorter. */
export function getMixSections(
  { beats, shift }: Grid,
  size: number,
): BeatSpan[] {
  const end = beats.length - 1;
  const first = modulo(shift, size);
  const edges = [0];
  for (let edge = first; edge < end; edge += size) {
    if (edge > ROUNDING_S) edges.push(edge);
  }
  return [...edges, end].slice(1).map((edge, i) => ({
    start: getBeatAt(beats, edges[i]),
    end: getBeatAt(beats, edge),
    count: edge - edges[i],
  }));
}

/**
 * Where sections have to begin, so that this one begins a phrase later or
 * earlier, or a beat if it is counted. `null` at the ends.
 */
export function findSectionShift(
  section: TrackPart,
  phrases: readonly TrackPart[],
  beats: readonly number[],
  direction: -1 | 1,
): number | null {
  if (section.counted) {
    const beat = getBeatPosition(beats, section.counted.start) + direction;
    const isInside = beat > -ROUNDING_S && beat < beats.length - 1;
    return isInside ? Math.round(beat) : null;
  }
  const phrase = phrases[section.first + direction];
  if (!phrase) return null;
  return beats.length > 1
    ? Math.floor(getBeatPosition(beats, phrase.start) + EARLY_SHARE)
    : phrase.first * BEATS_PER_PHRASE;
}

/** For a song in which no beat was found. */
export function getEvenBeats(seconds: number): number[] {
  const count = Math.max(1, Math.ceil(seconds / DEFAULT_BEAT_S));
  return Array.from({ length: count + 1 }, (_, i) => i * DEFAULT_BEAT_S);
}

/** The last one that has begun at `time`, or the first if none has. */
export function findPartAt<T extends Span>(
  parts: readonly T[],
  time: number,
): T | null {
  return (
    parts.findLast(({ start }) => start <= time + EARLY_S) ?? parts[0] ?? null
  );
}

/** Where the beam rests to show a part. */
export function getRest({ start, end }: Span): number {
  return Math.max(start, end - BEFORE_END_S);
}

/** What the picture has to hold to show all of a part. */
export function getSecondsToShow({ start, end }: Span): number {
  return VIEW_MARGIN * (end - start);
}

export function getTrackRest(
  notes: readonly PlacedNote[],
  part: TrackPart,
  width: TrackWidth,
): number {
  return width === 'note' ? getLanding(notes, part.notes[0]) : getRest(part);
}

/** The one whose place is nearest to `time`. */
export function findNearestPart<T extends Span>(
  parts: readonly T[],
  time: number,
  getPlace: (part: T) => number,
): T | null {
  const distance = (part: T) => Math.abs(getPlace(part) - time);
  return parts.reduce<T | null>(
    (best, part) =>
      best === null || distance(part) < distance(best) ? part : best,
    null,
  );
}

/** A kind of part, and the seconds of history that show one of them. */
export type View = Extent & { seconds: number };

/** What the picture of String mode shows of a note. */
const NOTE_VIEW_S = 0.62;
const MIN_VIEW_S = 1;
const VIEW_MARGIN = 1.06;
/** Everything has to be clearly more than the longest section. */
const ALL_PER_SECTION = 1.8;
const ALL_SHARE = 0.5;
/** Of its length. Closer up, the mix means all of it. */
const CLOSEST_MIX_SHARE = 0.5;

type Surroundings = { time: number; totalTime: number };

/**
 * How far each kind of part is zoomed out, from the narrowest to the widest.
 * Phrase and section are those at the beam.
 */
export function getTrackViews(
  notes: readonly PlacedNote[],
  phrases: TrackPart[],
  current: PlacedNote | null,
  grid: Grid,
  surroundings: Surroundings,
): View[] {
  const beats = SECTION_BEATS;
  if (!current) return withAll([], surroundings);
  const isAtBeam = (part: TrackPart) => part.notes.includes(current);
  const phrase = phrases.find(isAtBeam);
  const sections = SECTION_SIZES.flatMap((size): View[] => {
    const section = getSections(phrases, grid, size).find(isAtBeam);
    // As much as there is, it would be the same as everything.
    if (!section || section.notes.length === notes.length) return [];
    return [{ width: 'section', beats: size, seconds: toView(section) }];
  });
  const views: View[] = [{ width: 'note', beats, seconds: NOTE_VIEW_S }];
  if (phrase) views.push({ width: 'phrase', beats, seconds: toView(phrase) });
  return withAll([...views, ...sections], surroundings);
}

export function getMixViews(grid: Grid, surroundings: Surroundings): View[] {
  const sections = SECTION_SIZES.flatMap((size): View[] => {
    const parts = getMixSections(grid, size);
    const part = findPartAt(parts, surroundings.time);
    if (!part || parts.length === 1) return [];
    return [{ width: 'section', beats: size, seconds: toView(part) }];
  });
  return withAll(sections, surroundings);
}

/** The kind of part that `history` seconds show best. */
export function chooseExtent(views: readonly View[], history: number): Extent {
  const all = views.find((view) => view.width === 'all');
  // A phrase that fills a short song would be nearer.
  if (all && history >= all.seconds) return { width: 'all', beats: all.beats };
  const distance = ({ seconds }: View) => Math.abs(Math.log(seconds / history));
  const { width, beats } = views.reduce((best, view) =>
    distance(view) < distance(best) ? view : best,
  );
  return { width, beats };
}

/**
 * The view of what is selected is the one that was settled on, if any. A long
 * note, or a track that is short for its song, would otherwise turn into
 * something else with the next touch.
 */
export function withSettled(
  views: readonly View[],
  { width, beats }: Extent,
  history: number | null,
): readonly View[] {
  if (history === null) return views;
  return views.map((view) =>
    view.width === width && view.beats === beats
      ? { ...view, seconds: history }
      : view,
  );
}

/**
 * When a panel opens on a close view of the mix, all of it is meant. Zooming
 * from there leads to a section, so that the view has something to settle on.
 */
export function chooseMixExtent(
  views: readonly View[],
  history: number,
): Extent {
  const closest = Math.min(...views.map(({ seconds }) => seconds));
  return history < closest * CLOSEST_MIX_SHARE
    ? { width: 'all', beats: SECTION_BEATS }
    : chooseExtent(views, history);
}

function withAll(
  views: readonly View[],
  { time, totalTime }: Surroundings,
): View[] {
  const longest = Math.max(0, ...views.map(({ seconds }) => seconds));
  const seconds = Math.max(
    time,
    ALL_SHARE * totalTime,
    ALL_PER_SECTION * longest,
  );
  // The zoom ends at the whole song.
  const all = Math.max(MIN_VIEW_S, Math.min(seconds, totalTime));
  return [...views, { width: 'all', beats: SECTION_BEATS, seconds: all }];
}

function toView(part: Span): number {
  return Math.max(MIN_VIEW_S, getSecondsToShow(part));
}

/** Longer than a section, nobody hears it as one phrase. */
function isEndless(notes: PlacedNote[], beats: readonly number[]): boolean {
  const { start, end } = getSelectionSpan(notes);
  return (
    getBeatPosition(beats, end) - getBeatPosition(beats, start) > SECTION_BEATS
  );
}

function cutOnBeat(notes: PlacedNote[], { beats, shift }: Grid) {
  const begin = modulo(shift, COUNTED_PHRASE_BEATS);
  const getPiece = (note: PlacedNote) => {
    const position = getBeatPosition(beats, getNoteStart(note)) + EARLY_SHARE;
    return Math.floor((position - begin) / COUNTED_PHRASE_BEATS);
  };
  return groupBy(notes, getPiece).map((piece) => {
    const from = begin + getPiece(piece[0]) * COUNTED_PHRASE_BEATS;
    const last = beats.length - 1;
    const to = Math.min(last, from + COUNTED_PHRASE_BEATS);
    return {
      ...toPart(piece),
      counted: toBeatSpan(
        beats,
        getBeatAt(beats, Math.max(0, from)),
        getBeatAt(beats, to),
      ),
    };
  });
}

function toBeatSpan(
  beats: readonly number[],
  start: number,
  end: number,
): BeatSpan {
  const count = getBeatPosition(beats, end) - getBeatPosition(beats, start);
  return { start, end, count: Math.round(count) };
}

export function toPart(notes: PlacedNote[]): TrackPart {
  return {
    ...getSelectionSpan(notes),
    notes,
    first: 0,
    last: 0,
    counted: null,
  };
}

/** In the order in which each group appears. */
function groupBy<T>(items: readonly T[], getKey: (item: T) => number): T[][] {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const key = getKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

function modulo(value: number, size: number): number {
  return ((value % size) + size) % size;
}
