// From what the beat tracker reports to the beats a listener would tap.
//
// The ticks are not to be used as they are, for reasons that were measured on
// click files and on a synthetic band (kb/domain.md):
// - They are up to 40 ms off, early in one recording and late in the next, so
//   no constant puts them right. Onsets are off by the same 13 ms every time.
// - The tracker takes some three seconds to lock on, again after every pause.
// - It goes on through silence, and slowly loses the tempo there.

import { type RhythmData } from './RhythmAnalyser';

/** How much earlier than the attack an onset is reported, in seconds. */
export const ONSET_LEAD_S = 0.013;
/** An onset this close to a tick is the attack that the tick stands for. */
const SAME_EVENT_S = 0.06;
/** A pulse is still felt for this many beats after the last attack. */
const BEATS_WITHOUT_ATTACK = 4;
/** While it is locked on, the tracker changes its interval by less than this. */
const STEADY = 0.1;
/** This many steady beats in a row show that the tracker is locked on. */
const LOCKED_BEATS = 8;
/** What it takes to lock on is filled in from the steady side. */
const FILLED_BEATS = 8;
/**
 * Beats on each side that say where a beat belongs. Enough that one bad tick
 * moves nothing, and few enough to follow a change of tempo.
 */
const HALF_WINDOW = 4;

/** Seconds in the track's own time, ascending. */
export function findBeats({ ticks, onsets }: RhythmData): number[] {
  const patience =
    BEATS_WITHOUT_ATTACK * median(differences(ticks)) + SAME_EVENT_S;
  const isFelt = (time: number) =>
    onsets.some((onset) => {
      const since = time + SAME_EVENT_S - onset;
      return since >= 0 && since <= patience + SAME_EVENT_S;
    });

  const settle = (beats: number[]) => evenOut(alignToOnsets(beats, onsets));
  const stretches = steadyStretches(ticks.filter(isFelt)).map(settle);
  return stretches
    .flatMap((stretch, i) =>
      settle([
        ...before(stretch, stretches[i - 1]?.at(-1)),
        ...stretch,
        ...after(stretch, stretches[i + 1]?.[0]),
      ]),
    )
    .filter(isFelt);
}

/** A pause is an unsteady interval too, so no stretch reaches across one. */
function steadyStretches(ticks: number[]): number[][] {
  const stretches: number[][] = [];
  let stretch: number[] = [];
  for (const tick of ticks) {
    const usual = median(differences(stretch.slice(-HALF_WINDOW - 1)));
    const interval = tick - stretch[stretch.length - 1];
    if (usual > 0 && Math.abs(interval / usual - 1) > STEADY) {
      stretches.push(stretch);
      stretch = [];
    }
    stretch.push(tick);
  }
  return [...stretches, stretch].filter(({ length }) => length >= LOCKED_BEATS);
}

function before(stretch: number[], previous = 0): number[] {
  const [first, second] = stretch;
  const interval = second - first;
  // Up to halfway, and the stretch before fills the other half.
  const middle = previous > 0 ? (previous + first) / 2 : 0;
  const times = Array.from(
    { length: FILLED_BEATS },
    (_, i) => first - (FILLED_BEATS - i) * interval,
  );
  return times.filter((time) => time >= middle);
}

function after(stretch: number[], next = Infinity): number[] {
  const last = stretch[stretch.length - 1];
  const interval = last - stretch[stretch.length - 2];
  const times = Array.from(
    { length: FILLED_BEATS },
    (_, i) => last + (i + 1) * interval,
  );
  return times.filter((time) => time < (last + next) / 2);
}

/** Beats that nobody plays move along with the ones that are played. */
function alignToOnsets(ticks: number[], onsets: number[]): number[] {
  const errors = ticks.map((tick) => {
    const distances = onsets.map((onset) => onset + ONSET_LEAD_S - tick);
    const nearest = distances.reduce(
      (best, d) => (Math.abs(d) < Math.abs(best) ? d : best),
      Infinity,
    );
    return Math.abs(nearest) <= SAME_EVENT_S ? nearest : null;
  });
  const usual = median(errors.filter((error) => error !== null));
  return ticks.map((tick, i) => tick + (errors[i] ?? usual));
}

/**
 * An even pulse that still follows a change of tempo: intervals are smoothed
 * and added up, and the distance to the played beats, smoothed as well, keeps
 * the sum from drifting away.
 */
function evenOut(beats: number[]): number[] {
  const even = [0];
  for (const interval of smooth(differences(beats))) {
    even.push(even[even.length - 1] + interval);
  }
  const offsets = smooth(beats.map((beat, i) => beat - even[i]));
  return even.map((time, i) => time + offsets[i]);
}

/** The median ignores a bad value; the mean of medians leaves no steps. */
function smooth(values: number[]): number[] {
  return overWindow(overWindow(values, median), mean);
}

function overWindow(
  values: number[],
  estimate: (window: number[]) => number,
): number[] {
  return values.map((_, i) =>
    estimate(values.slice(Math.max(0, i - HALF_WINDOW), i + HALF_WINDOW + 1)),
  );
}

function differences(values: number[]): number[] {
  return values.slice(1).map((value, i) => value - values[i]);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
