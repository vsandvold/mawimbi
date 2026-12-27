import { describe, expect, it } from 'vitest';
import { scoreBeginnings, scoreNotes, type Note } from '../score';

const note = (start: number, midi: number, length = 0.4): Note => ({
  start,
  end: start + length,
  midi,
});

describe('scoreNotes', () => {
  const written = [note(0, 60), note(0.5, 62), note(1, 64), note(1.5, 65)];

  it('is 1 if all are found', () => {
    expect(scoreNotes(written, written).f).toBe(1);
  });

  it('counts what is missing and what is too much', () => {
    const found = [note(0, 60), note(0.5, 62), note(2, 70)];
    const { precision, recall, f } = scoreNotes(written, found);
    expect(precision).toBeCloseTo(2 / 3);
    expect(recall).toBe(0.5);
    expect(f).toBeCloseTo(4 / 7);
  });

  it('allows 50 ms and half a semitone', () => {
    const at = (start: number, midi: number) =>
      scoreNotes([note(1, 60)], [note(start, midi)]).f;
    expect(at(1.04, 60.4)).toBe(1);
    expect(at(1.06, 60)).toBe(0);
    expect(at(1, 61)).toBe(0);
  });

  it('uses each note once, and finds the most pairs', () => {
    expect(scoreNotes([note(1, 60)], [note(1, 60), note(1.01, 60)])).toEqual({
      precision: 0.5,
      recall: 1,
      f: 2 / 3,
    });
    // The first one could take either, the second one only the first.
    const both = [note(1.03, 60), note(1.0, 60)];
    expect(scoreNotes(both, [note(1.04, 60), note(1.07, 60)]).f).toBe(1);
  });

  it('is 0 if nothing is found', () => {
    expect(scoreNotes(written, [])).toEqual({ precision: 0, recall: 0, f: 0 });
  });
});

it('scoreBeginnings counts a chord once', () => {
  const chords = [note(0, 60), note(0.02, 64), note(1, 60), note(1.01, 64)];
  expect(scoreBeginnings(chords, [0.01, 1]).f).toBe(1);
  expect(scoreBeginnings(chords, [0.01]).recall).toBe(0.5);
});
