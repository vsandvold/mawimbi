import { expect, it } from 'vitest';
import { beatLight } from '../beatLight';

const beats = Array.from({ length: 20 }, (_, i) => i * 0.5);
const DECAY_S = 0.12;
const lightAt = (time: number) => beatLight(beats, time, DECAY_S);

it('lights up at the beat, and fades before the next', () => {
  expect(lightAt(5.02)).toBeGreaterThan(0.8);
  expect(lightAt(5.2)).toBeLessThan(0.25);
  expect(lightAt(5.49)).toBeLessThan(0.02);
});

it('never lights up early', () => {
  expect(lightAt(4.999)).toBeLessThan(0.02);
  expect(lightAt(-0.001)).toBe(0);
});

it('stays dark without a beat', () => {
  expect(beatLight([], 5, DECAY_S)).toBe(0);
});
