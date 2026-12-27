import { expect, it } from 'vitest';
import { evaluate, findShortcomings, makeWorse } from '../evaluate';
import { type Heard } from '../hearRecordings';
import { readRecordings, type Recording } from '../recordings';

const LIMITS = {
  vocals: { notes: 0.9, beginnings: 0.9 },
  solo: { notes: 0.9, beginnings: 0.9 },
  chords: { beginnings: 0.9 },
};

/** As if the note model found exactly what people wrote down. */
const hearPerfectly = ({ notes }: Recording): Heard => {
  const found = notes.map(({ start, end, midi }) => ({
    startTime: start,
    endTime: Math.max(end, start + 0.1),
    midiNote: midi,
    confidence: 1,
  }));
  return {
    melody: { notes: found, strictNotes: found, timeResolution: 0.01 },
    rhythm: { bpm: 0, confidence: 0, ticks: [], onsets: [] },
  };
};

it('passes a perfect detector and fails a worse one', () => {
  const recordings = readRecordings('recordings', 'opus');
  expect(recordings).toHaveLength(20);
  const heard = recordings.map(hearPerfectly);

  const right = evaluate(recordings, heard);
  expect(right.map(({ material }) => material)).toEqual(Object.keys(LIMITS));
  expect(findShortcomings(right, LIMITS)).toEqual([]);

  const worse = evaluate(recordings, heard.map(makeWorse));
  expect(findShortcomings(worse, LIMITS)).not.toEqual([]);
});
