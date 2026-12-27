// The notes of a recording where they are heard in the song (spec 013). What
// is a note was found in the recording, and the clips of the track say when it
// is played, so each edit of the clips is seen here without a new analysis.

import { type NoteEvent } from '../notes/events';
import {
  type Clip,
  getPlacement,
  MIN_CLIP_SECONDS,
  type Placement,
  toSongTime,
} from '../tracks/clips';

export type PlacedNote = Placement & {
  event: NoteEvent;
  /** Its place among all of the recording, from 0. Edits do not change it. */
  index: number;
  /** What belongs to it, in seconds of the recording: up to the next one. */
  from: number;
  to: number;
  /** Whether it is silent. It is then where it was recorded. */
  isRemoved: boolean;
  gainDb: number;
  semitones: number;
};

export type NoteSpan = Placement & Pick<PlacedNote, 'from' | 'to'>;

/**
 * A note is cut this long before it begins. The fade of the piece before ends
 * where the note begins, and that of the note itself is over by then.
 */
const CUT_LEAD_S = 0.01;
const SAME_SHIFT_S = 0.001;
const SAME_STRETCH = 1e-6;

/**
 * Every note as often as it is heard, and those that are not heard once, in
 * the order of the song. `homeShift` is where the recording was placed.
 */
export function placeNotes(
  events: readonly NoteEvent[],
  clips: readonly Clip[],
  duration: number,
  homeShift: number,
): PlacedNote[] {
  return findSpans(events, duration)
    .flatMap((span) => {
      const { start } = span.event;
      const heard = clips.filter(
        (clip) =>
          clip.offset <= start &&
          clip.offset + clip.length > start + CUT_LEAD_S,
      );
      if (heard.length === 0) {
        const home = { shift: homeShift, stretch: 1 };
        return [{ ...span, ...home, isRemoved: true, gainDb: 0, semitones: 0 }];
      }
      return heard.map((clip) => ({
        ...span,
        ...getPlacement(clip),
        isRemoved: false,
        gainDb: clip.gainDb ?? 0,
        semitones: clip.semitones ?? 0,
      }));
    })
    .sort((a, b) => getNoteStart(a) - getNoteStart(b));
}

/** In the song. */
export function getNoteStart(note: PlacedNote): number {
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

/** Whether a clip is a piece of one of these. */
export function isPieceOf(clip: Clip, spans: readonly NoteSpan[]): boolean {
  const middle = clip.offset + clip.length / 2;
  const placement = getPlacement(clip);
  return spans.some(
    (span) =>
      isSamePlacement(placement, span) &&
      middle >= span.from &&
      middle < span.to,
  );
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
