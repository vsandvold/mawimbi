import { expect, it } from 'vitest';
import { ageOfBeats, SHOWN_BEATS } from '../beatAges';

const beats = Array.from({ length: 20 }, (_, i) => i * 0.5);

it('counts back from the present, the latest beat first', () => {
  const ages = ageOfBeats(beats, 5.1);
  expect(ages).toHaveLength(SHOWN_BEATS);
  expect(ages[0]).toBeCloseTo(0.1, 5);
  expect(ages[1]).toBeCloseTo(0.6, 5);
});

it('knows a beat when it arrives, and never earlier', () => {
  expect(ageOfBeats(beats, 5)[0]).toBe(0);
  expect(ageOfBeats(beats, 4.999)[0]).toBeCloseTo(0.499, 5);
});

it('leaves no light where there is no beat', () => {
  expect(Math.min(...ageOfBeats([], 5))).toBeGreaterThan(100);
  expect(ageOfBeats(beats, 0.2)[1]).toBeGreaterThan(100);
  expect(ageOfBeats(beats, -1)[0]).toBeGreaterThan(100);
});
