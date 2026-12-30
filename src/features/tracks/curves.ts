// How a setting changes over the song (spec 015, decision 1). Of a track, or of
// the whole mix. So far that is the volume, for fades.

/** From one level to another, in a straight line. Times are of the song. */
export type Ramp = {
  id: string;
  start: number;
  end: number;
  /** 0 is silence, 1 the level that the fader has. */
  from: number;
  to: number;
};

/** By the setting that changes. Another one is another key. */
export type Curves = {
  /**
   * Of all of a track, or of the mix. After the effects, as a fader is, so that
   * echo and reverb fade as well.
   */
  volume?: Ramp[];
  /**
   * Of a part of a track. Before the effects, like the attack and release of a
   * note: its echo rings out, and those of the notes before it are left alone.
   */
  partVolume?: Ramp[];
};

/** Against damaged files. No user should meet it. */
export const MAX_RAMPS = 200;

/** Up to here in a straight line from the point before. */
export type CurvePoint = { time: number; level: number };

/** Those of a track, ready to play. */
export type TrackCurvePoints = Record<keyof Curves, readonly CurvePoint[]>;

export const NO_CURVE_POINTS: TrackCurvePoints = { volume: [], partVolume: [] };

const FULL_LEVEL = 1;
/** What would be a jump takes this long, or it would be a click. */
export const JUMP_SECONDS = 0.01;
/** A fade that ends this close to the end of the sound reaches it. */
const NEAR_END_S = 0.1;

type Line = Omit<Ramp, 'id'>;

/**
 * The level over time. Outside of the ramps it is full, and where they overlap,
 * the quieter one counts. After the sound has ended, the level stays as it is,
 * or the echoes of a song that has faded out would come back.
 */
export function getCurvePoints(
  ramps: readonly Ramp[],
  soundEnd: number,
): CurvePoint[] {
  if (ramps.length === 0) return [];
  const last = Math.max(...ramps.map(({ end }) => end), soundEnd) + 1;
  const held = ramps
    .filter(({ end }) => end >= soundEnd - NEAR_END_S)
    .map(({ end, to }) => ({ start: end, end: last, from: to, to }));
  const lines: Line[] = [...ramps, ...held].sort((a, b) => a.start - b.start);
  const edges = lines.flatMap(({ start, end }) => [start, end]);
  const times = [...new Set(edges)].sort((a, b) => a - b);

  const points = [{ time: times[0], level: FULL_LEVEL }];
  let active: Line[] = [];
  let next = 0;
  for (const [i, start] of times.slice(0, -1).entries()) {
    const end = times[i + 1];
    while (next < lines.length && lines[next].start <= start) {
      active.push(lines[next++]);
    }
    active = active.filter((line) => line.end >= end);
    const inside = [start, ...findCrossings(active, start, end), end];
    points.push(
      ...inside.map((time) => ({ time, level: getMin(active, time) })),
    );
  }
  if (held.length === 0) {
    points.push({ time: times.at(-1)!, level: FULL_LEVEL });
  }
  return softenJumps(withoutRepeats(points));
}

/** 1 without any points. */
export function getLevelAt(
  points: readonly CurvePoint[],
  time: number,
): number {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  const [before, after] = [points[low - 1], points[low]];
  if (!before) return points[0]?.level ?? FULL_LEVEL;
  if (!after) return before.level;
  const share = (time - before.time) / (after.time - before.time);
  return before.level + share * (after.level - before.level);
}

function getMin(lines: readonly Line[], time: number): number {
  return Math.min(FULL_LEVEL, ...lines.map((line) => getLineLevel(line, time)));
}

function getLineLevel({ start, end, from, to }: Line, time: number): number {
  return from + ((time - start) / (end - start)) * (to - from);
}

/** Where another one becomes the quieter. */
function findCrossings(
  lines: readonly Line[],
  start: number,
  end: number,
): number[] {
  const crossings = lines.flatMap((a, i) =>
    lines.slice(i + 1).flatMap((b) => {
      const before = getLineLevel(a, start) - getLineLevel(b, start);
      const after = getLineLevel(a, end) - getLineLevel(b, end);
      if (before * after >= 0) return [];
      return [start + ((end - start) * before) / (before - after)];
    }),
  );
  return crossings.sort((a, b) => a - b);
}

function withoutRepeats(points: CurvePoint[]): CurvePoint[] {
  return points.filter(
    ({ time, level }, i) =>
      i === 0 || time !== points[i - 1].time || level !== points[i - 1].level,
  );
}

/** Two points at one time are a jump. It is over by then. */
function softenJumps(points: CurvePoint[]): CurvePoint[] {
  const softened: CurvePoint[] = [];
  for (const point of points) {
    const last = softened.at(-1);
    if (last && last.time === point.time) {
      softened.pop();
      const earlier = softened.at(-1);
      const time = point.time - JUMP_SECONDS;
      if (!earlier || earlier.time < time) {
        softened.push({
          time,
          level: getLevelAt(earlier ? [earlier, last] : [last], time),
        });
      }
    }
    softened.push(point);
  }
  return softened;
}
