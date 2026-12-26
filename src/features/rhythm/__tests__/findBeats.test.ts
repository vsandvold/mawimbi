import { describe, expect, it } from 'vitest';
import { findBeats } from '../findBeats';

const INTERVAL_S = 0.5;
/** Onsets are always reported this much early (kb/domain.md). */
const ONSET_LEAD_S = 0.013;

const played = (count: number, from = 0.2, interval = INTERVAL_S) =>
  Array.from({ length: count }, (_, i) => from + i * interval);
const heard = (attacks: number[]) => attacks.map((t) => t - ONSET_LEAD_S);
const track = (ticks: number[], onsets: number[]) =>
  findBeats({ bpm: 120, confidence: 3, ticks, onsets });

function expectOnBeat(beats: number[], truth: number[], tolerance = 0.01) {
  for (const beat of truth) {
    const miss = Math.min(...beats.map((time) => Math.abs(time - beat)));
    expect(miss, `nothing at ${beat} s`).toBeLessThan(tolerance);
  }
}

describe('findBeats', () => {
  it.each([-0.03, 0.03])('puts right a tracker that is %f s off', (error) => {
    const truth = played(32);
    const beats = track(
      truth.map((t) => t + error),
      heard(truth),
    );
    expectOnBeat(beats, truth, 0.001);
  });

  it('is even although the playing is not', () => {
    const truth = played(32);
    const loose = truth.map((t, i) => t + 0.02 * Math.sin(i * 2.4));
    const beats = track(truth, heard(loose)).slice(2, 30);
    for (let i = 1; i < beats.length; i++) {
      expect(Math.abs(beats[i] - beats[i - 1] - INTERVAL_S)).toBeLessThan(0.01);
    }
  });

  it('follows a change of tempo', () => {
    const truth = [0.2];
    for (let i = 0; i < 31; i++) truth.push(truth[i] + 0.6 - 0.005 * i);
    // The first and last beats lag, because only one side says where they are.
    expectOnBeat(track(truth, heard(truth)), truth.slice(3, -3), 0.012);
  });

  it('fills in what the tracker needed to lock on', () => {
    const truth = played(32);
    const lost = [0.45, 0.95, 1.3, 1.6, 1.95, 2.3];
    const beats = track([...lost, ...truth.slice(5)], heard(truth));
    expectOnBeat(beats, truth);
    expect(beats.filter((t) => t < truth[5] - 0.1)).toHaveLength(5);
  });

  it('stops a bar after the last attack, while the tracker goes on', () => {
    const beats = track(played(40), heard(played(16)));
    expect(beats).toHaveLength(16 + 4);
  });

  // mawimbi#590: one smoothing across the pause used to move the beats on
  // both sides and to invent some in between.
  it('keeps to the beat on both sides of a pause', () => {
    const first = played(16);
    const second = played(16, 14.33);
    const ticks = [...first, ...second];
    const beats = track(ticks, heard(ticks));
    expectOnBeat(beats, ticks, 0.001);
    const felt = first[15] + 4.5 * INTERVAL_S;
    expect(beats.filter((t) => t > felt && t < second[0] - 0.1)).toHaveLength(
      0,
    );
  });

  it('finds nothing where nothing is played', () => {
    expect(track([], [])).toEqual([]);
    expect(track(played(32), [])).toEqual([]);
    expect(track(played(4), heard(played(4)))).toEqual([]);
  });
});
