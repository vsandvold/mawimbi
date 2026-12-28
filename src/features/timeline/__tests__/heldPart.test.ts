import { describe, expect, it } from 'vitest';
import { getDragAmount, getSpread } from '../heldPart';
import { SCRUB_MOVEMENT_THRESHOLD_PX as THRESHOLD_PX } from '../scrubGesture';

const ORIGIN = { x: 100, y: 200 };

describe('heldPart', () => {
  it('counts semitones up and steps in time to the right', () => {
    const up = { x: 0, y: 200 - THRESHOLD_PX - 26 };
    expect(getDragAmount('pitch', ORIGIN, up)).toBeCloseTo(2);
    const left = { x: 100 - THRESHOLD_PX - 24, y: 0 };
    expect(getDragAmount('time', ORIGIN, left)).toBeCloseTo(-1);
  });

  it('begins at nothing', () => {
    const point = { x: 100, y: 200 + THRESHOLD_PX };
    expect(getDragAmount('pitch', ORIGIN, point)).toBeCloseTo(0);
  });

  it('does not divide by fingers that touch each other', () => {
    expect(getSpread([ORIGIN, ORIGIN])).toBeGreaterThan(0);
    expect(getSpread([ORIGIN, { x: 160, y: 280 }])).toBe(100);
  });
});
