// The beat of the song as it is arranged (spec 013, decision 4). It moves with
// the clips of the track that has it, and goes on where that track is silent.
// The grid is what one edits and counts in on. What lights up at the beam are
// only the beats that are heard (`useBeats`).

import { type Clip } from '../tracks/clips';
import { arrangeTimes } from './arrangeTimes';

/** Where no beat was found. */
export const DEFAULT_BEAT_S = 0.5;
/** A beat this much longer or shorter is still the next one. */
const STEADY = 0.25;
/** How many beats say how long one is. */
const NEARBY_BEATS = 8;
/** Of a beat. What lasts this much longer was meant to end with it. */
const LATE_SHARE = 0.15;
const ROUNDING_S = 1e-4;
/**
 * A beat has begun this long before it does. An edit can move the beats by a
 * few ms, and the beam would then rest just ahead of the one it was set to.
 */
const EARLY_S = 0.03;

/**
 * Seconds of the song, ascending, from its beginning to the first beat after or
 * around `end`. `beats` are those of the recording, and `homeShift` is where it
 * was placed, which counts when nothing of it is left. Empty without a beat.
 */
export function getSongBeats(
  beats: readonly number[],
  clips: readonly Clip[],
  homeShift: number,
  end: number,
): number[] {
  const arranged = arrangeTimes(beats, clips);
  const heard =
    arranged.length > 1 ? arranged : beats.map((beat) => beat + homeShift);
  if (heard.length < 2) return [];
  const filled = fillGaps(heard);
  const [first, second] = filled;
  const [last, beforeLast] = [filled.at(-1)!, filled.at(-2)!];
  // Beats are found a little early, so a loop ends just after its last one.
  const enough = end - EARLY_S;
  return [
    ...countUp(first, first - second, 0).reverse(),
    ...filled.filter((beat) => beat >= -ROUNDING_S),
    ...countUp(last, last - beforeLast, enough + last - beforeLast),
  ].map((beat) => Math.max(0, beat));
}

/** Around `time`, in seconds. */
export function getBeatLength(beats: readonly number[], time: number): number {
  const next = findNext(beats, time);
  const last = next === -1 ? beats.length : next;
  const nearby = beats.slice(
    Math.max(0, last - NEARBY_BEATS),
    last + NEARBY_BEATS,
  );
  return median(getIntervals(nearby)) ?? DEFAULT_BEAT_S;
}

/** The last beat that has begun at `time`, or the first if none has. */
export function findBeatIndex(beats: readonly number[], time: number): number {
  const next = findNext(beats, time + EARLY_S);
  return next === -1 ? beats.length - 1 : Math.max(0, next - 1);
}

export function findNearestBeat(
  beats: readonly number[],
  time: number,
): number | null {
  return beats.reduce<number | null>(
    (best, beat) =>
      best === null || Math.abs(beat - time) < Math.abs(best - time)
        ? beat
        : best,
    null,
  );
}

/**
 * How far to move what is at `time` by so many half beats. It keeps its place
 * within the beat, also where the tempo changes.
 */
export function getMoveOnBeat(
  beats: readonly number[],
  time: number,
  halfBeats: number,
): number {
  if (beats.length < 2) return (halfBeats * DEFAULT_BEAT_S) / 2;
  const nearest = findNearestBeat(beats, time)!;
  const index = beats.indexOf(nearest);
  return getBeatAt(beats, index + halfBeats / 2) - nearest;
}

/** Also between two beats, and beyond the first and the last. */
export function getBeatAt(beats: readonly number[], position: number): number {
  const before = Math.min(beats.length - 2, Math.max(0, Math.floor(position)));
  const interval = beats[before + 1] - beats[before];
  return beats[before] + (position - before) * interval;
}

/** Where a time is among the beats: the reverse of `getBeatAt`. */
export function getBeatPosition(
  beats: readonly number[],
  time: number,
): number {
  const next = findNext(beats, time);
  const after = next === -1 ? beats.length - 1 : Math.max(1, next);
  const interval = beats[after] - beats[after - 1];
  return after - 1 + (time - beats[after - 1]) / interval;
}

/** Beats that follow each other. Between them is a part of the song. */
export type BeatSpan = { start: number; end: number; count: number };

/** From the beat that has begun at `time`, at most to the end of the song. */
export function getBeatSpan(
  beats: readonly number[],
  time: number,
  count: number,
): BeatSpan {
  const first = Math.min(findBeatIndex(beats, time), beats.length - 2);
  const last = Math.min(beats.length - 1, first + Math.max(1, count));
  return { start: beats[first], end: beats[last], count: last - first };
}

/**
 * After how long something that begins at `start` can begin again, in time
 * with the beat, in steps of so many beats.
 */
export function getPeriod(
  beats: readonly number[],
  start: number,
  seconds: number,
  stepBeats: number,
): number {
  const length = seconds / getBeatLength(beats, start);
  const steps = Math.ceil((length - LATE_SHARE) / stepBeats);
  return getMoveOnBeat(beats, start, 2 * stepBeats * Math.max(1, steps));
}

/** The first beat after `time`, or -1. */
function findNext(beats: readonly number[], time: number): number {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (beats[middle] > time) high = middle;
    else low = middle + 1;
  }
  return low === beats.length ? -1 : low;
}

function fillGaps(heard: readonly number[]): number[] {
  let interval = median(getIntervals(heard))!;
  const filled = [heard[0]];
  for (const beat of heard.slice(1)) {
    const last = filled.at(-1)!;
    const gap = beat - last;
    const count = Math.round(gap / interval);
    if (count > 1) {
      // What comes back in time is reached evenly, anything else at a jump.
      const isInTime = Math.abs(gap - count * interval) < STEADY * interval;
      const step = isInTime ? gap / count : interval;
      for (let i = 1; i < count; i++) filled.push(last + i * step);
    } else if (isSteady(gap, interval)) {
      interval = gap;
    }
    filled.push(beat);
  }
  return filled;
}

/** From `from` in steps, which can be negative, as far as `limit`. */
function countUp(from: number, step: number, limit: number): number[] {
  const count = Math.floor((limit - from) / step + ROUNDING_S);
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    return from + (i + 1) * step;
  });
}

function isSteady(interval: number, usual: number): boolean {
  return Math.abs(interval / usual - 1) <= STEADY;
}

function getIntervals(times: readonly number[]): number[] {
  return times.slice(1).map((time, i) => time - times[i]);
}

function median(values: number[]): number | undefined {
  return values.sort((a, b) => a - b)[values.length >> 1];
}
