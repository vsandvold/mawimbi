import { describe, expect, it } from 'vitest';
import { planCountIn } from '../planCountIn';

/** 100 BPM, starting at 0.2 s. */
const beats = Array.from({ length: 50 }, (_, i) => 0.2 + i * 0.6);

function expectTimes(times: number[], expected: number[]) {
  expect(times).toHaveLength(expected.length);
  times.forEach((time, i) => expect(time).toBeCloseTo(expected[i], 6));
}

describe('planCountIn', () => {
  it('counts the four beats before a recording that starts on a beat', () => {
    expectTimes(planCountIn(beats, beats[20]), beats.slice(16, 20));
  });

  it.each([
    ['a little after a beat', 0.1, 16],
    ['a little before the next beat', 0.5, 17],
  ])('stays on the beats when it starts %s', (_, late, first) => {
    const times = planCountIn(beats, beats[20] + late);
    expectTimes(times, beats.slice(first, first + 4));
  });

  it('goes on in tempo before the first beat and after the last', () => {
    expectTimes(planCountIn(beats, 0.2), [-2.2, -1.6, -1, -0.4]);
    const end = beats[49];
    expectTimes(planCountIn(beats, end + 6), [
      end + 3.6,
      end + 4.2,
      end + 4.8,
      end + 5.4,
    ]);
  });

  it('follows the tempo where it starts, not that of the whole song', () => {
    const slower = [...beats, ...beats.map((beat) => 31 + beat * 2)];
    const [first, second] = planCountIn(slower, 31 + beats[20] * 2);
    expect(second - first).toBeCloseTo(1.2, 6);
  });

  it('counts at 120 BPM without a beat', () => {
    expectTimes(planCountIn([], 5), [3, 3.5, 4, 4.5]);
  });
});
