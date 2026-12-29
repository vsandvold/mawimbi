import { describe, expect, it } from 'vitest';
import { formatChange, getScale, sayChange, toTimeSteps } from '../partChanges';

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
  ] as const)('shows %s %s as such', (kind, value, isOnBeat, text) => {
    expect(formatChange(kind, value, isOnBeat)).toBe(text);
  });

  it('says more above the finger', () => {
    expect(sayChange('pitch', 1, true)).toBe('+1 semitone');
    expect(sayChange('pitch', -2, true)).toBe('−2 semitones');
    expect(sayChange('time', 0, true)).toBe('Where it was');
  });

  it('has the recorded length in the middle', () => {
    const { min, max, toEven, fromEven } = getScale('length', true).even!;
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
});
