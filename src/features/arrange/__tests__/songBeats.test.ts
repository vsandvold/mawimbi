import { describe, expect, it } from 'vitest';
import { planCountIn } from '../../rhythm/planCountIn';
import { type Clip } from '../../tracks/clips';
import {
  findBeatIndex,
  getBeatAt,
  getBeatLength,
  getBeatPosition,
  getBeatSpan,
  getMoveOnBeat,
  getPeriod,
  getSongBeats,
} from '../songBeats';

const BEAT_S = 0.5;
const BEATS = Array.from({ length: 16 }, (_, i) => 0.25 + i * BEAT_S);
const DURATION = 8;

const clip = (start: number, offset: number, length: number): Clip => ({
  id: `${start}`,
  start,
  offset,
  length,
});
const WHOLE = [clip(0, 0, DURATION)];

it.each([0.1, 0.25, 1.5, 7.75, 9])('knows the beat at %s s', (time) => {
  expect(getBeatAt(BEATS, getBeatPosition(BEATS, time))).toBeCloseTo(time);
});

describe('the beat of the song', () => {
  it('goes from its beginning to its end', () => {
    const beats = getSongBeats(BEATS, WHOLE, 0, 9.8);
    expect(beats[0]).toBeCloseTo(0.25);
    expect(beats.at(-1)).toBeCloseTo(10.25);
    expectEven(beats);
  });

  it('has no beat more for the little that is left after the last', () => {
    expect(getSongBeats(BEATS, WHOLE, 0, 8.26).at(-1)).toBeCloseTo(8.25);
    expect(getSongBeats(BEATS, WHOLE, 0, 8.3).at(-1)).toBeCloseTo(8.75);
  });

  it('begins before its track does', () => {
    const beats = getSongBeats(BEATS, [clip(3, 0, DURATION)], 3, 11);
    expect(beats[0]).toBeCloseTo(0.25);
    expectEven(beats);
  });

  it('goes on where the drums are cut out', () => {
    const cut = [clip(0, 0, 2), clip(5, 5, 3)];
    expectEven(getSongBeats(BEATS, cut, 0, DURATION));
    // Not at the distance of the beats around the gap (#669).
    const counts = planCountIn(getSongBeats(BEATS, cut, 0, DURATION), 4);
    expectEven(counts);
  });

  it('goes on at the last interval where they come back out of time', () => {
    const cut = [clip(0, 0, 2), clip(5.25, 5, 3)];
    const beats = getSongBeats(BEATS, cut, 0, DURATION);
    const inGap = beats.filter((beat) => beat > 1 && beat < 5);
    expectEven(inGap);
    expect(beats).toContainEqual(expect.closeTo(5.5));
  });

  it('is still known when nothing of the drums is left', () => {
    expect(getSongBeats(BEATS, [], 1, 8)[0]).toBeCloseTo(0.25);
  });

  it('is empty without a beat', () => {
    expect(getSongBeats([], WHOLE, 0, DURATION)).toEqual([]);
  });
});

describe('moving on the beat', () => {
  it('keeps the place within it', () => {
    const ahead = BEATS[4] - 0.03;
    for (const halfBeats of [-3, -1, 1, 2, 5]) {
      const moved = ahead + getMoveOnBeat(BEATS, ahead, halfBeats);
      expect(moved).toBeCloseTo(BEATS[4] + (halfBeats * BEAT_S) / 2 - 0.03);
    }
  });

  it('follows a tempo that changes', () => {
    const faster = [0, 1, 1.8, 2.4];
    expect(getMoveOnBeat(faster, 1.02, 2)).toBeCloseTo(0.8);
    expect(getMoveOnBeat(faster, 1.02, -2)).toBeCloseTo(-1);
    // Beyond the last one as well.
    expect(getMoveOnBeat(faster, 2.4, 2)).toBeCloseTo(0.6);
  });

  it('takes a usual tempo without a beat', () => {
    expect(getMoveOnBeat([], 3, 1)).toBe(0.25);
    expect(getBeatLength([], 3)).toBe(0.5);
  });
});

it('finds the beat that has begun last', () => {
  expect(findBeatIndex(BEATS, 0)).toBe(0);
  expect(findBeatIndex(BEATS, BEATS[3])).toBe(3);
  expect(findBeatIndex(BEATS, BEATS[3] - 0.01)).toBe(3);
  expect(findBeatIndex(BEATS, BEATS[3] - 0.05)).toBe(2);
  expect(findBeatIndex(BEATS, 99)).toBe(15);
});

it('ends a part of the song with the song', () => {
  expect(getBeatSpan(BEATS, 1.3, 4)).toEqual({
    start: 1.25,
    end: 3.25,
    count: 4,
  });
  expect(getBeatSpan(BEATS, 7.3, 4)).toEqual({
    start: 7.25,
    end: 7.75,
    count: 1,
  });
  expect(getBeatSpan(BEATS, 99, 4)).toEqual({
    start: 7.25,
    end: 7.75,
    count: 1,
  });
});

it.each([
  [0.9, 1, 1],
  [2.05, 1, 2],
  [1.9, 1, 2],
  [0.4, 0.5, 0.5],
  [0.2, 0.5, 0.25],
])('%s s are followed on the beat', (seconds, stepBeats, period) => {
  expect(getPeriod(BEATS, 0.25, seconds, stepBeats)).toBeCloseTo(period);
});

function expectEven(beats: number[]): void {
  for (const [i, beat] of beats.slice(1).entries()) {
    expect(beat - beats[i]).toBeCloseTo(BEAT_S);
  }
}
