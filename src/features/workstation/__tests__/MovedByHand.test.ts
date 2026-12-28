import { describe, expect, it } from 'vitest';
import { MovedByHand } from '../MovedByHand';

describe('MovedByHand', () => {
  it('adds up what was moved, and knows it by the place', () => {
    const moved = new MovedByHand();
    expect(moved.get('note', 1)).toBe(0);
    moved.move('note', 1, 0.5);
    moved.move('note', 1.5, 0.25);
    expect(moved.get('note', 1.75)).toBeCloseTo(0.75);
    expect(moved.get('other', 1.75)).toBe(0);
  });

  it('has the former value again where an undo puts it', () => {
    const moved = new MovedByHand();
    moved.move('note', 1, 0.02);
    moved.move('note', 1.02, 0.02);
    expect(moved.get('note', 1.04)).toBeCloseTo(0.04);
    expect(moved.get('note', 1.02)).toBeCloseTo(0.02);
    expect(moved.get('note', 1)).toBe(0);
  });

  it('finds a section whose beats were worked out again', () => {
    const moved = new MovedByHand();
    moved.move('mix', 4, 2);
    expect(moved.get('mix', 6.01)).toBeCloseTo(2);
    expect(moved.get('mix', 7)).toBe(0);
  });
});
