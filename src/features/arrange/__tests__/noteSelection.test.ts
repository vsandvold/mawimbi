import { describe, expect, it } from 'vitest';
import { type NoteEvent } from '../../notes/events';
import {
  countPhrases,
  findNeighbour,
  findNoteAt,
  getLanding,
  getSelectionSpan,
  selectAround,
} from '../noteSelection';
import { placeNotes } from '../placedNotes';

const PHRASES = [0, 0, 1, 1, 2];
const EVENTS: NoteEvent[] = PHRASES.map((phrase, i) => ({
  start: 1 + i,
  end: 1.5 + i,
  pitches: [60],
  phrase,
}));
const CLIP = { id: 'a', start: 0, offset: 0, length: 10 };
const NOTES = placeNotes(EVENTS, [CLIP], 10, 0);

const indices = (notes: { index: number }[]) => notes.map(({ index }) => index);

describe('the note at the beam', () => {
  it.each([
    [0, 0],
    [1, 0],
    [1.99, 0],
    [2, 1],
    [9, 4],
  ])('at %s s is number %s', (time, index) => {
    expect(findNoteAt(NOTES, time)?.index).toBe(index);
  });

  it('is there no more than its track', () => {
    expect(findNoteAt([], 1)).toBeNull();
  });

  it('is found again where the beam lands on it', () => {
    for (const note of NOTES) {
      expect(findNoteAt(NOTES, getLanding(NOTES, note))).toBe(note);
    }
  });
});

it.each([
  ['note', 1, [1]],
  ['phrase', 1, [0, 1]],
  ['section', 2, [0, 1, 2, 3]],
  ['section', 9, [0, 1, 2, 3, 4]],
  ['track', 1, [0, 1, 2, 3, 4]],
] as const)('%s of %s', (width, phrases, expected) => {
  const selected = selectAround(NOTES, NOTES[1], { width, phrases });
  expect(indices(selected)).toEqual(expected);
});

it('steps from note to note, and otherwise from phrase to phrase', () => {
  expect(findNeighbour(NOTES, NOTES[1], 'note', 1)?.index).toBe(2);
  expect(findNeighbour(NOTES, NOTES[0], 'note', -1)).toBeNull();
  expect(findNeighbour(NOTES, NOTES[1], 'phrase', 1)?.index).toBe(2);
  expect(findNeighbour(NOTES, NOTES[3], 'section', -1)?.index).toBe(0);
  expect(findNeighbour(NOTES, NOTES[4], 'phrase', 1)).toBeNull();
  expect(findNeighbour(NOTES, NOTES[1], 'track', 1)).toBeNull();
});

it('spans from the first beginning to the last end', () => {
  expect(getSelectionSpan(NOTES.slice(1, 3))).toEqual({ start: 2, end: 3.5 });
  expect(countPhrases(NOTES)).toBe(3);
});
