import { outputToNotesPoly } from '@spotify/basic-pitch';
import { describe, expect, it } from 'vitest';
import { decodeNotes, LOWEST_MIDI, type ModelOutput } from '../decodeNotes';

const KEYS = 88;
const FIRST_MIDI = 21;
const LOWEST_HZ = 440 * 2 ** ((LOWEST_MIDI + 0.01 - 69) / 12);
const HIGHEST_HZ = 1760;
const FRAME_THRESHOLD = 0.3;
const SETTINGS = [
  { onsetThreshold: 0.5, minFrames: 5 },
  { onsetThreshold: 0.7, minFrames: 9 },
];

const copy = (rows: number[][]) => rows.map((row) => [...row]);

const decodeWithLibrary = (
  { frames, onsets }: ModelOutput,
  { onsetThreshold, minFrames }: (typeof SETTINGS)[number],
) =>
  outputToNotesPoly(
    copy(frames),
    copy(onsets),
    onsetThreshold,
    FRAME_THRESHOLD,
    minFrames,
    true,
    HIGHEST_HZ,
    LOWEST_HZ,
  );

function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Notes that overlap, dip and blur into the next key, over some noise. */
function createOutput(seed: number, frameCount: number): ModelOutput {
  const random = createRandom(seed);
  const noise = () =>
    Array.from({ length: frameCount }, () =>
      Array.from({ length: KEYS }, () => 0.35 * random() ** 4),
    );
  const frames = noise();
  const onsets = noise();
  for (let n = 0; n < frameCount / 6; n++) {
    const key = Math.floor(random() * KEYS);
    const start = Math.floor(random() * frameCount);
    const length = Math.floor(random() * 40);
    const level = 0.2 + 0.8 * random();
    if (random() < 0.7) onsets[start][key] = random();
    for (let i = start; i < Math.min(start + length, frameCount); i++) {
      // In steps, so that some are equal
      const value = Math.round(20 * level * (0.6 + 0.4 * random())) / 20;
      frames[i][key] = random() < 0.1 ? 0.1 : value;
      if (key < KEYS - 1) frames[i][key + 1] = value / 2;
    }
  }
  return { frames, onsets };
}

describe('decodeNotes', () => {
  it.each(SETTINGS)('finds the same notes as the library (%o)', (settings) => {
    for (let seed = 1; seed <= 20; seed++) {
      const output = createOutput(seed, 300);
      const notes = decodeNotes(output, settings);
      expect(notes.length).toBeGreaterThan(10);
      expect(notes).toEqual(decodeWithLibrary(output, settings));
    }
  });

  it('leaves the output of the model as it is', () => {
    const output = createOutput(1, 100);
    const before = structuredClone(output);
    decodeNotes(output, SETTINGS[0]);
    expect(output).toEqual(before);
  });

  it('finds nothing in silence', () => {
    const silence = Array.from({ length: 50 }, () => Array(KEYS).fill(0));
    expect(
      decodeNotes({ frames: silence, onsets: silence }, SETTINGS[0]),
    ).toEqual([]);
    expect(decodeNotes({ frames: [], onsets: [] }, SETTINGS[0])).toEqual([]);
  });

  it('hears the lowest string of a bass', () => {
    const frames = Array.from({ length: 50 }, () => Array(KEYS).fill(0));
    const onsets = copy(frames);
    onsets[10][LOWEST_MIDI - FIRST_MIDI] = 0.9;
    for (let i = 10; i < 40; i++) frames[i][LOWEST_MIDI - FIRST_MIDI] = 0.9;
    const [note] = decodeNotes({ frames, onsets }, SETTINGS[0]);
    expect(note).toMatchObject({ startFrame: 10, pitchMidi: LOWEST_MIDI });
  });
});
