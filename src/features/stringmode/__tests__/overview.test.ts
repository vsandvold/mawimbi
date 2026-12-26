import { describe, expect, it } from 'vitest';
import { CH, CHANNELS, type FlowLine } from '../flowLine';
import { loudnessOverview } from '../overview';

const HOP_S = 0.1;

function lineOf(loudness: number[]): FlowLine {
  const data = new Float32Array(loudness.length * CHANNELS);
  loudness.forEach((value, i) => (data[i * CHANNELS + CH.loudness] = value));
  return { hop: HOP_S, count: loudness.length, data };
}
const overview = (
  loudness: number[],
  { startTime = 0, gain = 1, totalTime = 2 } = {},
) =>
  Array.from(
    loudnessOverview({ line: lineOf(loudness), startTime, gain }, totalTime, 4),
  );

describe('loudnessOverview', () => {
  it('keeps a short sound at its full height', () => {
    const loudness = Array(19).fill(0);
    loudness[7] = 1;
    expect(overview(loudness)).toEqual([0, 1, 0, 0]);
  });

  it('leaves no gaps where the strip is finer than the analysis', () => {
    expect(overview([1, 1], { totalTime: 0.2 })).toEqual([1, 1, 1, 1]);
  });

  it('puts a track where it starts in the song', () => {
    expect(overview([1, 1], { startTime: 1 })).toEqual([0, 0, 1, 0]);
  });

  it('follows the fader, and never leaves its row', () => {
    expect(overview([0.5], { gain: 0.5 })[0]).toBeCloseTo(0.25, 6);
    expect(overview([0.5], { gain: 9 })[0]).toBe(1);
  });

  it('leaves out what sounds after the end', () => {
    expect(overview(Array(100).fill(1), { totalTime: 1 })).toHaveLength(4);
  });
});
