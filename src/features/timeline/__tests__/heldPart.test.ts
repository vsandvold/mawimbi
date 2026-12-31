import { describe, expect, it } from 'vitest';
import { getDragDistance } from '../heldPart';
import { SCRUB_MOVEMENT_THRESHOLD_PX as THRESHOLD_PX } from '../scrubGesture';

const ORIGIN = { x: 100, y: 200 };

describe('getDragDistance', () => {
  it('is more to the right and up, and less to the left and down', () => {
    const right = { x: 100 + THRESHOLD_PX + 26, y: 0 };
    expect(getDragDistance(ORIGIN, right, false)).toBeCloseTo(26);
    const up = { x: 0, y: 200 - THRESHOLD_PX - 26 };
    expect(getDragDistance(ORIGIN, up, true)).toBeCloseTo(26);
    const left = { x: 100 - THRESHOLD_PX - 24, y: 0 };
    expect(getDragDistance(ORIGIN, left, false)).toBeCloseTo(-24);
    const down = { x: 0, y: 200 + THRESHOLD_PX + 24 };
    expect(getDragDistance(ORIGIN, down, true)).toBeCloseTo(-24);
  });

  it('begins at nothing', () => {
    const point = { x: 100, y: 200 + THRESHOLD_PX };
    expect(getDragDistance(ORIGIN, point, true)).toBeCloseTo(0);
  });
});
