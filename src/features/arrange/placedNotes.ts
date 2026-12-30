// The notes of a recording where they are heard in the song (spec 013). What
// is a note was found in the recording, and the clips of the track say when it
// is played, so each edit of the clips is seen here without a new analysis.

import { type NoteEvent } from '../notes/events';
import { findGaps } from './findGaps';
import { numberSongPhrases } from './songPhrases';
import {
  type Clip,
  getPlacement,
  MIN_CLIP_SECONDS,
  type Placement,
  toSongTime,
} from '../tracks/clips';
import { createOverlapFinder } from '../../shared/findOverlaps';

export type PlacedNote = Placement & {
  event: NoteEvent;
  /** Its place among all of the recording, from 0. Edits do not change it. */
  index: number;
  /** Its phrase, counted from 0 in the order of the song. */
  phrase: number;
  /** What belongs to it, in seconds of the recording: up to the next one. */
  from: number;
  to: number;
  /** Whether it is silent. It is then where it would be heard. */
  isRemoved: boolean;
  gainDb: number;
  semitones: number;
};

export type NoteSpan = Placement &
  Pick<PlacedNote, 'from' | 'to'> &
  Partial<Pick<PlacedNote, 'isRemoved'>>;

/**
 * A note is cut this long before it begins. The fade of the piece before ends
 * where the note begins, and that of the note itself is over by then.
 */
export const CUT_LEAD_S = 0.01;
const SAME_SHIFT_S = 0.001;
const SAME_STRETCH = 1e-6;
/** Two notes this close together are heard as one. */
const SAME_PLACE_S = 0.05;

/**
 * Every note as often as it is heard, and those that were taken out, in the
 * order of the song. `homeShift` is where the recording was placed.
 */
export function placeNotes(
  events: readonly NoteEvent[],
  clips: readonly Clip[],
  duration: number,
  homeShift: number,
): PlacedNote[] {
  const spans = findSpans(events, duration);
  const findClips = createOverlapFinder(clips, ({ offset, length }) => ({
    start: offset,
    end: offset + length,
  }));
  const heard = spans.map((span) => {
    const { start } = span.event;
    return findClips({ start, end: start })
      .filter(
        (clip) =>
          clip.offset <= start &&
          clip.offset + clip.length > start + CUT_LEAD_S,
      )
      .map((clip) => ({
        ...span,
        ...getPlacement(clip),
        isRemoved: false,
        gainDb: clip.gainDb ?? 0,
        semitones: clip.semitones ?? 0,
      }));
  });
  const gaps = findGaps(
    heard.map((notes) => notes.map(getDisplacement)),
    homeShift,
  );
  const removed = gaps.map(({ index, shift }) => ({
    ...spans[index],
    shift,
    stretch: 1,
    isRemoved: true,
    gainDb: 0,
    semitones: 0,
  }));
  const placed = [...heard.flat(), ...removed]
    // What would be before the song was taken out of it for good.
    .filter((note) => getNoteStart(note) > -SAME_SHIFT_S)
    .sort((a, b) => getNoteStart(a) - getNoteStart(b));
  return numberSongPhrases(withoutCovered(placed));
}

/** In the song. */
export function getNoteStart(note: Placement & { event: NoteEvent }): number {
  return toSongTime(note, note.event.start);
}

/** Where it has died away in the song. */
export function getNoteEnd(note: PlacedNote): number {
  return toSongTime(note, Math.min(note.event.end, note.to));
}

export function isSamePlacement(a: Placement, b: Placement): boolean {
  return (
    Math.abs(a.shift - b.shift) < SAME_SHIFT_S &&
    Math.abs(a.stretch - b.stretch) < SAME_STRETCH
  );
}

/** Without those that are the same as one before. */
export function getPlacements(placements: readonly Placement[]): Placement[] {
  const groups = new Map<number, Placement[]>();
  return placements.filter((placement) => {
    const isKnown = getNearGroups(groups, placement).some((group) =>
      group.some((other) => isSamePlacement(other, placement)),
    );
    if (!isKnown) addToGroup(groups, placement);
    return !isKnown;
  });
}

/** Which of the spans have something of a clip, at the same placement. */
export function createSpanFinder(
  spans: readonly NoteSpan[],
): (clip: Clip) => NoteSpan[] {
  // By placement first: of a whole track, each has a span as long as the song.
  const groups = new Map<number, NoteSpan[]>();
  for (const span of spans) addToGroup(groups, span);
  const finders = new Map(
    [...groups].map(([key, group]) => [
      key,
      createOverlapFinder(group, ({ from, to }) => ({ start: from, end: to })),
    ]),
  );
  return (clip) => {
    const placement = getPlacement(clip);
    const start = clip.offset - SAME_SHIFT_S;
    const end = clip.offset + clip.length + SAME_SHIFT_S;
    return getNearGroups(finders, placement).flatMap((find) =>
      find({ start, end }).filter((span) => isSamePlacement(placement, span)),
    );
  };
}

function addToGroup<T extends Placement>(
  groups: Map<number, T[]>,
  item: T,
): void {
  const key = getGroupKey(item);
  const group = groups.get(key);
  if (group) group.push(item);
  else groups.set(key, [item]);
}

/** Those that can have the same placement: rounding can put them apart. */
function getNearGroups<T>(
  groups: ReadonlyMap<number, T>,
  placement: Placement,
): T[] {
  const key = getGroupKey(placement);
  return [key - 1, key, key + 1]
    .map((near) => groups.get(near))
    .filter((group) => group !== undefined);
}

function getGroupKey({ shift }: Placement): number {
  return Math.floor(shift / SAME_SHIFT_S);
}

/** Whether a clip is a piece of one of these. */
export function createPieceTest(
  spans: readonly NoteSpan[],
): (clip: Clip) => boolean {
  const find = createSpanFinder(spans);
  return (clip) => {
    const middle = clip.offset + clip.length / 2;
    return find(clip).some(({ from, to }) => middle >= from && middle < to);
  };
}

function findSpans(events: readonly NoteEvent[], duration: number) {
  const isLongEnough = (event: NoteEvent) =>
    duration - event.start >= MIN_CLIP_SECONDS;
  return events.filter(isLongEnough).map((event, index, all) => {
    const from = Math.max(0, event.start - CUT_LEAD_S);
    const next = all[index + 1];
    return {
      event,
      index,
      // What is left before the first one would be too short for a clip.
      from: index === 0 && from < MIN_CLIP_SECONDS ? 0 : from,
      to: next ? next.start - CUT_LEAD_S : duration,
    };
  });
}

/**
 * Without the removed notes that something else took the place of, such as the
 * copies of a phrase. Between those, one would step to notes that nobody
 * misses.
 */
function withoutCovered(notes: Omit<PlacedNote, 'phrase'>[]) {
  const covered = new Set<Omit<PlacedNote, 'phrase'>>();
  for (let first = 0; first < notes.length; first++) {
    if (!notes[first].isRemoved) continue;
    let end = first;
    while (notes[end + 1]?.isRemoved) end++;
    const isForeign = (note: Omit<PlacedNote, 'phrase'> | undefined) =>
      note !== undefined &&
      Math.abs(getDisplacement(note) - notes[first].shift) >= SAME_SHIFT_S;
    if (isForeign(notes[first - 1]) && isForeign(notes[end + 1])) {
      const { shift } = notes[first];
      const { phrase } = notes[first].event;
      for (const note of notes) {
        const isSameGap =
          note.isRemoved &&
          note.shift === shift &&
          note.event.phrase === phrase;
        if (isSameGap) covered.add(note);
      }
    }
    first = end;
  }
  const heard = notes.filter((note) => !note.isRemoved);
  // A note that was only moved may lie on top of one that is still missed.
  const times = new Map<number, number>();
  for (const { index } of heard) times.set(index, (times.get(index) ?? 0) + 1);
  const copies = heard.filter(({ index }) => times.get(index)! > 1);
  const isReplaced = (note: Omit<PlacedNote, 'phrase'>) =>
    note.isRemoved &&
    copies.some(
      (other) =>
        Math.abs(getNoteStart(other) - getNoteStart(note)) < SAME_PLACE_S,
    );
  return notes.filter((note) => !covered.has(note) && !isReplaced(note));
}

/** How much later than in the recording it begins. */
function getDisplacement(note: Placement & { event: NoteEvent }): number {
  return getNoteStart(note) - note.event.start;
}
