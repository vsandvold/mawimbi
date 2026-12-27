// The notes of a recording where they are heard in the song (spec 013). What
// is a note was found in the recording, and the clips of the track say when it
// is played, so each edit of the clips is seen here without a new analysis.

import { type NoteEvent } from '../notes/events';
import {
  type Clip,
  getClipEnd,
  getShift,
  MIN_CLIP_SECONDS,
} from '../tracks/clips';

export type PlacedNote = {
  event: NoteEvent;
  /** Its place among all of the recording, from 0. Edits do not change it. */
  index: number;
  /** What belongs to it, in seconds of the recording: up to the next one. */
  from: number;
  to: number;
  /** From a time in the recording to the one in the song. */
  shift: number;
  /** Whether it is silent. It is then where it was recorded. */
  isRemoved: boolean;
  gainDb: number;
};

export type NoteSpan = Pick<PlacedNote, 'from' | 'to' | 'shift'>;

/**
 * A note is cut this long before it begins. The fade of the piece before ends
 * where the note begins, and that of the note itself is over by then.
 */
const CUT_LEAD_S = 0.01;
const SAME_SHIFT_S = 0.001;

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
        return [{ ...span, shift: homeShift, isRemoved: true, gainDb: 0 }];
      }
      return heard.map((clip) => ({
        ...span,
        shift: getShift(clip),
        isRemoved: false,
        gainDb: clip.gainDb ?? 0,
      }));
    })
    .sort((a, b) => getNoteStart(a) - getNoteStart(b));
}

/** In the song. */
export function getNoteStart({ event, shift }: PlacedNote): number {
  return event.start + shift;
}

/** Where it has died away in the song. */
export function getNoteEnd({ event, to, shift }: PlacedNote): number {
  return Math.min(event.end, to) + shift;
}

export function isSameShift(a: number, b: number): boolean {
  return Math.abs(a - b) < SAME_SHIFT_S;
}

/** Whether a clip is a piece of one of these. */
export function isPieceOf(clip: Clip, spans: readonly NoteSpan[]): boolean {
  const middle = (clip.start + getClipEnd(clip)) / 2;
  const shift = getShift(clip);
  return spans.some(
    (span) =>
      isSameShift(shift, span.shift) &&
      middle >= span.from + span.shift &&
      middle < span.to + span.shift,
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
