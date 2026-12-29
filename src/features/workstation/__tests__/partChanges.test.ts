import { describe, expect, it } from 'vitest';
import {
  formatChange,
  getScale,
  sayChange,
  takeStep,
  toTimeSteps,
} from '../partChanges';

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

  it('is twice as long after four taps, and half as long after four back', () => {
    let length = 100;
    for (let i = 0; i < 4; i++) length = takeStep('length', length, 1);
    expect(length).toBeCloseTo(200);
    for (let i = 0; i < 8; i++) length = takeStep('length', length, -1);
    expect(length).toBeCloseTo(50);
  });

  it('has the recorded length in the middle', () => {
    const { toShare, fromShare } = getScale('length', true);
    expect([50, 100, 200].map(toShare!)).toEqual([0, 0.5, 1]);
    expect([0, 0.5, 1].map(fromShare!)).toEqual([50, 100, 200]);
  });

  it('counts in half beats, or in moments of 20 ms', () => {
    expect(toTimeSteps(0.74, true, 0.5)).toBe(3);
    expect(toTimeSteps(0.04, false, 0.5)).toBeCloseTo(2);
  });
});
