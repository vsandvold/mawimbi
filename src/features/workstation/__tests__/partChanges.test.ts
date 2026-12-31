import { describe, expect, it } from 'vitest';
import {
  dragValue,
  formatChange,
  getScale,
  type Measure,
  sayChange,
  toTimeSteps,
} from '../partChanges';

const MEASURE: Measure = { isOnBeat: true, beat: 0.5, seconds: 8, reach: 8 };

describe('partChanges', () => {
  it.each([
    ['pitch', 3, true, '+3'],
    ['pitch', -1, true, '−1'],
    ['length', 84.1, true, '84 %'],
    ['volume', -3, true, '−3 dB'],
    ['time', 0, true, '0'],
    ['time', 1, true, '+½ beat'],
    ['time', -2, true, '−1 beat'],
    ['time', 3, true, '+1½ beats'],
    ['time', 2, false, '+40 ms'],
    ['clone', -8, true, '−4 beats'],
    ['fadeIn', 0.25, true, '0.25 s'],
    ['fadeOut', 2.5, true, '2.5 s'],
  ] as const)('shows %s %s as such', (kind, value, isOnBeat, text) => {
    expect(formatChange(kind, value, { isOnBeat })).toBe(text);
  });

  it('says more above the finger', () => {
    expect(sayChange('pitch', 1, MEASURE)).toBe('+1 semitone');
    expect(sayChange('pitch', -2, MEASURE)).toBe('−2 semitones');
    expect(sayChange('time', 0, MEASURE)).toBe('Where it was');
    expect(sayChange('clone', 0, MEASURE)).toBe('No copy');
    expect(sayChange('fadeIn', 0, MEASURE)).toBe('No fade');
  });

  it('has the recorded length in the middle', () => {
    const { min, max, toEven, fromEven } = getScale('length', MEASURE).even!;
    expect([50, 75, 100, 150, 200].map(toEven)).toEqual([
      min,
      min / 2,
      0,
      max / 2,
      max,
    ]);
    expect([min, -1, 0, 1, max].map(fromEven)).toEqual([50, 99, 100, 102, 200]);
  });

  it('counts in half beats, or in moments of 20 ms', () => {
    expect(toTimeSteps(0.74, true, 0.5)).toBe(3);
    expect(toTimeSteps(0.04, false, 0.5)).toBeCloseTo(2);
  });

  it('lets a copy go right after the part, however long that is', () => {
    expect(getScale('clone', MEASURE).max).toBe(32);
    expect(getScale('clone', { ...MEASURE, reach: 0.5 }).max).toBe(8);
    expect(getScale('clone', { ...MEASURE, isOnBeat: false }).max).toBe(400);
    expect(getScale('time', { ...MEASURE, isOnBeat: false }).max).toBe(25);
  });

  // A key goes on by one, so each has to be another value, there and back.
  it.each([0.3, 8, 240])('has 100 lengths for a fade in %s s', (seconds) => {
    const { max, even } = getScale('fadeIn', { ...MEASURE, seconds });
    const { toEven, fromEven } = even!;
    expect(fromEven(0)).toBe(0);
    expect(fromEven(100)).toBeCloseTo(max);
    for (let position = 0; position <= 100; position++) {
      expect(toEven(fromEven(position))).toBeCloseTo(position);
    }
  });

  it('goes as far as a finger does', () => {
    expect(dragValue('pitch', MEASURE, 3, 26)).toBe(5);
    expect(dragValue('volume', MEASURE, 0, -24)).toBe(-3);
    expect(dragValue('volume', MEASURE, 0, -999)).toBe(-24);
    const short = { ...MEASURE, reach: 1 };
    expect(dragValue('time', short, 0, 48)).toBe(2);
    // A long part is as easy to reach as a short one.
    expect(dragValue('clone', MEASURE, 0, 240)).toBe(32);
    expect(dragValue('length', MEASURE, 100, 125)).toBe(200);
    expect(dragValue('length', MEASURE, 100, -125)).toBe(50);
    expect(dragValue('fadeOut', MEASURE, 0, 200)).toBe(8);
    expect(dragValue('fadeOut', MEASURE, 8, -200)).toBe(0);
  });
});
