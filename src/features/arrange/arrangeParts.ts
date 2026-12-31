// Lays stretches of a song one after the other (spec 013, decisions 0, 3 and
// 4): what all edits of its arrangement are made of. A note belongs to where it
// begins, so each track is cut where its own notes are, and what is held over a
// cut dies away.

import {
  type Clip,
  getClipEnd,
  getPlacement,
  MIN_CLIP_SECONDS,
  toSongTime,
} from '../tracks/clips';
import { createId, type NewId, type Recording, tidy } from './operations';
import {
  CUT_LEAD_S,
  getNoteEnd,
  getNoteStart,
  isSamePlacement,
  type PlacedNote,
} from './placedNotes';

/** What one track plays. */
export type Part = {
  clips: readonly Clip[];
  notes: readonly PlacedNote[];
  recording: Recording;
};

/** In seconds of the song. */
export type Span = { start: number; end: number };

/** What was between `start` and `end` is then at `at`. */
export type Stretch = Span & {
  at: number;
  /** How long the last note may ring on past the end, in beats. */
  ringBeats?: number;
};

export type Timing = {
  beat: number;
  /** A cut goes to the beginning of a note that is closer than this. */
  snap: number;
};

/** Of a beat. Closer than this, a note is meant to be on it. */
const SNAP_SHARE = 0.25;
/** A note that is held over a cut is gone after this long. */
const RING_BEATS = 1;
/** The last note of what is taken along is heard whole, but not a pad. */
export const WHOLE_NOTE_BEATS = 4;
/** Shorter than this, nothing is held that one would hear. */
const MIN_HELD_S = 0.05;
const ROUNDING_S = 1e-6;

export function getTiming(beat: number, isOnBeat: boolean): Timing {
  return { beat, snap: isOnBeat ? beat * SNAP_SHARE : 0 };
}

/**
 * All tracks are cut at the same beats and stay in time with each other. A
 * note can begin a little before its beat. If that would be before the song,
 * all of it begins that much later.
 */
export function arrangeParts(
  parts: readonly Part[],
  stretches: readonly Stretch[],
  timing: Timing,
  newId: NewId = createId,
): (Clip[] | null)[] {
  return moveToStart(
    parts,
    parts.map((part) => layOut(part, stretches, timing, newId)),
  );
}

export function moveToStart(
  parts: readonly Part[],
  arranged: readonly Clip[][],
): (Clip[] | null)[] {
  const earliest = Math.min(0, ...arranged.flat().map(({ start }) => start));
  return arranged.map((clips, i) =>
    tidy(
      clips.map((clip) => ({ ...clip, start: clip.start - earliest })),
      parts[i].recording,
    ),
  );
}

/** Not in order, and not joined where nothing was cut. */
export function layOut(
  part: Part,
  stretches: readonly Stretch[],
  timing: Timing,
  newId: NewId = createId,
): Clip[] {
  const joined = joinStretches(stretches);
  const findCut = createCutFinder(part.notes, timing);
  const known = new Set<string>();
  return joined.flatMap((stretch, i) =>
    part.clips.flatMap((clip) => {
      const piece = cutOut(part, clip, stretch, timing.beat, findCut, {
        before: joined[i - 1],
        after: joined[i + 1],
      });
      if (!piece) return [];
      const id = known.has(piece.id) ? newId() : piece.id;
      known.add(id);
      return [
        { ...piece, id, start: piece.start + stretch.at - stretch.start },
      ];
    }),
  );
}

/**
 * Where a cut at `time` goes in this track: just before the note nearest to
 * it, if that is close enough to be meant.
 */
export function getCut(
  notes: readonly PlacedNote[],
  time: number,
  { snap }: Timing,
): number {
  let nearest: PlacedNote | null = null;
  let distance = snap - ROUNDING_S;
  for (const note of notes) {
    const away = Math.abs(getNoteStart(note) - time);
    if (note.isRemoved || away >= distance) continue;
    nearest = note;
    distance = away;
  }
  const cut = nearest ? toSongTime(nearest, nearest.from) : time - CUT_LEAD_S;
  return Math.max(0, cut);
}

/** All clips are cut at the same few times, so each is looked for once. */
function createCutFinder(
  notes: readonly PlacedNote[],
  timing: Timing,
): (time: number) => number {
  const known = new Map<number, number>();
  return (time) => {
    const cut = known.get(time) ?? getCut(notes, time, timing);
    known.set(time, cut);
    return cut;
  };
}

/** As one, where one goes on where the one before it ends. */
function joinStretches(stretches: readonly Stretch[]): Stretch[] {
  const joined: Stretch[] = [];
  for (const stretch of stretches) {
    if (stretch.end - stretch.start < ROUNDING_S) continue;
    const last = joined.at(-1);
    const goesOn =
      last &&
      Math.abs(last.end - stretch.start) < ROUNDING_S &&
      Math.abs(last.at - last.start - (stretch.at - stretch.start)) <
        ROUNDING_S;
    if (goesOn) {
      last.end = stretch.end;
      last.ringBeats = stretch.ringBeats;
    } else {
      joined.push({ ...stretch });
    }
  }
  return joined;
}

type Neighbours = { before?: Stretch; after?: Stretch };

/** What a stretch has of a clip, still where it is in the song. */
function cutOut(
  { notes }: Part,
  clip: Clip,
  { start, end, ringBeats = RING_BEATS }: Stretch,
  beat: number,
  findCut: (time: number) => number,
  { before, after }: Neighbours,
): Clip | null {
  const heldAt = (time: number) => findHeld(notes, clip, findCut(time));

  let from = start <= 0 ? 0 : findCut(start);
  const heldBefore = start <= 0 ? null : heldAt(start);
  if (heldBefore && !(before && heldAt(before.end) === heldBefore)) {
    // It began before, so it stays there. What lasts longer than that is no
    // note that ends, and would leave a hole.
    const noteEnd = getNoteEnd(heldBefore);
    const isPad = noteEnd - from > WHOLE_NOTE_BEATS * beat;
    const next = toSongTime(heldBefore, heldBefore.to);
    if (!isPad) from = Math.min(next, noteEnd + beat);
  }

  let to = end === Infinity ? Infinity : findCut(end);
  if (from >= to) return null;
  let ring = 0;
  const heldAfter = end === Infinity ? null : heldAt(end);
  if (heldAfter && !(after && heldAt(after.start) === heldAfter)) {
    const rest = Math.min(getNoteEnd(heldAfter), getClipEnd(clip)) - to;
    ring = Math.min(rest, ringBeats * beat);
    to += ring;
  }
  return slice(clip, { start: from, end: to }, Math.min(ring, beat));
}

/** The note of `clip` that sounds at `time` and began before. */
function findHeld(
  notes: readonly PlacedNote[],
  clip: Clip,
  time: number,
): PlacedNote | null {
  if (clip.start >= time || getClipEnd(clip) <= time) return null;
  const placement = getPlacement(clip);
  const last = notes.findLast(
    (note) =>
      !note.isRemoved &&
      isSamePlacement(note, placement) &&
      note.event.start >= clip.offset &&
      getNoteStart(note) < time,
  );
  return last && getNoteEnd(last) - time > MIN_HELD_S ? last : null;
}

/** The part of a clip between two times of the song. */
export function slice(
  clip: Clip,
  { start, end }: Span,
  fadeOutSeconds = 0,
): Clip | null {
  const { fadeIn, fadeOut, ...rest } = clip;
  const { stretch = 1 } = clip;
  const isBeginKept = start <= clip.start + ROUNDING_S;
  const isEndKept = end >= getClipEnd(clip) - ROUNDING_S;
  const from = isBeginKept ? clip.start : start;
  const to = isEndKept ? getClipEnd(clip) : end;
  const length = (to - from) / stretch;
  if (length < MIN_CLIP_SECONDS - ROUNDING_S) return null;
  const piece: Clip = {
    ...rest,
    start: from,
    offset: clip.offset + (from - clip.start) / stretch,
    length: isBeginKept && isEndKept ? clip.length : length,
  };
  const sounding = to - from;
  if (fadeIn && isBeginKept) piece.fadeIn = Math.min(fadeIn, sounding);
  if (fadeOut && isEndKept) piece.fadeOut = Math.min(fadeOut, sounding);
  if (fadeOutSeconds > 0) {
    piece.fadeOut = Math.min(
      Math.max(fadeOutSeconds, piece.fadeOut ?? 0),
      sounding,
    );
  }
  return piece;
}
