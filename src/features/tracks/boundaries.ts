// The user's corrections of where events begin, kept with the track (spec 013,
// decision 0). Times are in the recording, like those of notes and beats.

/** Both lists ascend and hold no time twice. */
export type Boundaries = {
  /** Where an event begins that was not found. */
  split: number[];
  /** Where an event was found that belongs to the one before. */
  joined: number[];
};

export const NO_CORRECTIONS: Boundaries = { split: [], joined: [] };

/**
 * How far an event may be from where it was when it was joined. A later
 * version of Mawimbi may find it at a slightly different time.
 */
const SAME_BEGINNING_S = 0.03;

/** Shorter than this, nobody hears an event of its own. */
export const MIN_EVENT_S = 0.05;

export function hasCorrections({ split, joined }: Boundaries): boolean {
  return split.length > 0 || joined.length > 0;
}

/** Where events begin, after the corrections. */
export function correctBeginnings(
  found: readonly number[],
  { split, joined }: Boundaries = NO_CORRECTIONS,
): number[] {
  const kept = found.filter(
    (time) => !includesTime(joined, time) && !includesTime(split, time),
  );
  return [...kept, ...split].sort((a, b) => a - b);
}

/**
 * The corrections with an event beginning at `time`, or `null` if another one
 * begins too close to it. `beginnings` are those of the events as they are.
 */
export function splitAt(
  { split, joined }: Boundaries,
  beginnings: readonly number[],
  time: number,
): Boundaries | null {
  const isTooClose = beginnings.some(
    (beginning) => Math.abs(beginning - time) < MIN_EVENT_S,
  );
  const isInside = beginnings.length > 0 && time > beginnings[0];
  if (isTooClose || !isInside) return null;
  return { split: insert(split, time), joined };
}

/**
 * The corrections with the event that begins at `beginning` as a part of the
 * one before, or `null` if there is none before.
 */
export function joinToPrevious(
  { split, joined }: Boundaries,
  beginnings: readonly number[],
  beginning: number,
): Boundaries | null {
  if (beginnings.indexOf(beginning) < 1) return null;
  return {
    split: split.filter((time) => time !== beginning),
    // An event that only the user's split made is gone without its split.
    joined: split.includes(beginning) ? joined : insert(joined, beginning),
  };
}

function includesTime(times: readonly number[], time: number): boolean {
  return times.some((other) => Math.abs(other - time) <= SAME_BEGINNING_S);
}

function insert(times: readonly number[], time: number): number[] {
  return [...new Set([...times, time])].sort((a, b) => a - b);
}
