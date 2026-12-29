import { expect, it } from 'vitest';
import { getClips, type Clip } from '../clips';
import { getPieceKey, toSegments } from '../clipSegments';

const RATE = 1000;
const RECORDING = 10 * RATE;
const EDGE = 10;

let id = 0;
const clip = (
  start: number,
  offset: number,
  length: number,
  rest: Partial<Clip> = {},
): Clip => ({ id: `${id++}`, start, offset, length, ...rest });

const segments = (...clips: Clip[]) => toSegments(clips, RECORDING, RATE);

const whole = {
  offset: 0,
  length: RECORDING,
  fadeIn: 0,
  fadeOut: 0,
  gain: 1,
  sends: { echo: 0, space: 0 },
};

it('plays a track without clips as it was recorded', () => {
  for (const duration of [10, undefined]) {
    const clips = getClips({ startTime: 2, duration });
    expect(segments(...clips)).toEqual([{ ...whole, start: 2000 }]);
  }
});

it('plays clips that run on as one, also where others lie in between', () => {
  // Cuts between two samples, and sums that are not exact.
  const cuts = [0, 0.1234567, 0.3000004, 3.3333333, 9.7, 10];
  const pieces = cuts
    .slice(1)
    .map((end, i) => clip(cuts[i], cuts[i], end - cuts[i]));
  expect(segments(...pieces)).toEqual([{ ...whole, start: 0 }]);

  const other = clip(3, 5, 0.1);
  const withOther = [...pieces, other].sort((a, b) => a.start - b.start);
  expect(segments(...withOther)).toHaveLength(2);
  expect(segments(...withOther)[0]).toEqual({ ...whole, start: 0 });
});

it.each([
  ['a gap', clip(1.1, 1.1, 1)],
  ['another place of the recording', clip(1, 5, 1)],
  ['another level', clip(1, 1, 1, { gainDb: -3 })],
  ['a fade', clip(1, 1, 1, { fadeIn: 0.1 })],
  ['an echo', clip(1, 1, 1, { echo: 10 })],
  ['a reverb', clip(1, 1, 1, { space: 10 })],
])('does not join over %s', (_name, second) => {
  expect(segments(clip(0, 0, 1), second)).toHaveLength(2);
});

it('fades the ends that a cut made, and plays on under the next clip', () => {
  expect(segments(clip(0, 0, 1), clip(1, 5, 5))).toEqual([
    { ...whole, start: 0, length: 1000 + EDGE, fadeOut: EDGE },
    { ...whole, start: 1000, offset: 5000, length: 5000, fadeIn: EDGE },
  ]);
});

it('fades within the clip where the recording has nothing more', () => {
  expect(segments(clip(0, 5, 4.995))[0]).toMatchObject({
    length: 5000,
    fadeOut: EDGE,
  });
});

it('uses the fades that were asked for instead', () => {
  const [first] = segments(clip(0, 2, 1, { fadeIn: 0.5, fadeOut: 1 }));
  expect(first).toMatchObject({ length: 1000, fadeIn: 500, fadeOut: 1000 });
});

it('stays inside a recording that is shorter than it was', () => {
  expect(toSegments([clip(0, 8, 2), clip(3, 9.5, 0.5)], 9000, RATE)).toEqual([
    { ...whole, start: 0, offset: 8000, length: 1000, fadeIn: EDGE },
  ]);
});

it('plays a changed clip from a piece of its own, as long as it sounds', () => {
  const higher = clip(1, 1, 1, { semitones: 2 });
  const held = clip(2, 2, 1, { stretch: 1.5, gainDb: -20 });
  const [, second, third] = segments(clip(0, 0, 1), higher, held);
  const piece = { ...whole, offset: 0, fadeIn: EDGE, fadeOut: EDGE };
  expect(second).toEqual({
    ...piece,
    start: 1000,
    length: 1000 + EDGE,
    piece: getPieceKey(higher),
  });
  expect(third).toEqual({
    ...piece,
    start: 2000,
    length: 1500 + EDGE,
    gain: expect.closeTo(0.1),
    piece: getPieceKey(held),
  });
});

it('keeps the attack at the beginning of the recording, also changed', () => {
  expect(segments(clip(0, 0, 1, { stretch: 2 }))[0]).toMatchObject({
    length: 2000 + EDGE,
    fadeIn: 0,
  });
});

it('never joins changed clips, because each is rendered for itself', () => {
  const change = { semitones: 1 };
  expect(segments(clip(0, 0, 1, change), clip(1, 1, 1, change))).toHaveLength(
    2,
  );
});
