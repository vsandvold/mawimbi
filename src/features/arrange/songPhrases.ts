// The phrases of the song, which are not those of the recording once a part of
// it is repeated, moved or cut (spec 013).

import { type NoteEvent } from '../notes/events';
import { type Placement, toSongTime } from '../tracks/clips';

type Placed = Placement & { event: NoteEvent; index: number };
type Phrase = { source: number; last: Placed; indices: Set<number> };

/** Set apart by this much more than they were recorded, notes are two. */
const APART_S = 2;

/**
 * `notes` have to be in the order of the song. One goes on with the last
 * phrase that came from the same one of the recording, unless that has begun
 * anew. A note that was moved past another does not begin a phrase.
 */
export function numberSongPhrases<T extends Placed>(
  notes: readonly T[],
): (T & { phrase: number })[] {
  const phrases: Phrase[] = [];
  return notes.map((note) => {
    const { event, index } = note;
    let phrase = phrases.findLastIndex(({ source }) => source === event.phrase);
    if (phrase === -1 || !goesOn(phrases[phrase], note)) {
      phrase = phrases.length;
      phrases.push({ source: event.phrase, last: note, indices: new Set() });
    }
    phrases[phrase].last = note;
    phrases[phrase].indices.add(index);
    return { ...note, phrase };
  });
}

function goesOn({ last, indices }: Phrase, note: Placed): boolean {
  const isAgain = indices.has(note.index) && note.index < last.index;
  const added = getDisplacement(note) - getDisplacement(last);
  return !isAgain && Math.abs(added) < APART_S;
}

function getDisplacement(note: Placed): number {
  return toSongTime(note, note.event.start) - note.event.start;
}
