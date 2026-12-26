import { beforeEach, describe, expect, it } from 'vitest';
import { formatFrameSummary, frameStats } from '../frameStats';

describe('frameStats', () => {
  beforeEach(() => frameStats.reset());

  it('has nothing to say before anything played', () => {
    expect(frameStats.read()).toBeNull();
  });

  it('sums up what the owner reads on a phone', () => {
    for (let i = 0; i < 99; i++) frameStats.add(16.7, 0.4, 2);
    frameStats.add(48, 0.6, 2);

    const summary = frameStats.read()!;
    expect(summary).toMatchObject({ frames: 100, longestMs: 48, scale: 2 });
    expect(summary.onTimePercent).toBeCloseTo(99);
    expect(formatFrameSummary(summary)).toBe(
      'Frames on time 99.0 % of 100 · longest 48 ms · script 0.40 ms · DPR 2',
    );
  });

  it('does not take a pause for a late frame', () => {
    frameStats.add(16.7, 0.4, 2);
    frameStats.add(5000, 0.4, 2);
    expect(frameStats.read()).toMatchObject({ frames: 1, longestMs: 16.7 });
  });
});
