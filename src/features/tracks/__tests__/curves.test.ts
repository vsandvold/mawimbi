import { describe, expect, it } from 'vitest';
import { getCurvePoints, getLevelAt, JUMP_SECONDS, type Ramp } from '../curves';
import LevelPlayback from '../LevelPlayback';

const ramp = (start: number, end: number, from: number, to: number): Ramp => ({
  id: `${start}-${end}-${from}`,
  start,
  end,
  from,
  to,
});
const levels = (ramps: Ramp[], soundEnd: number, times: number[]) => {
  const points = getCurvePoints(ramps, soundEnd);
  return times.map((time) => Number(getLevelAt(points, time).toFixed(3)));
};

describe('getCurvePoints', () => {
  it('is full where there is no ramp', () => {
    expect(levels([], 10, [0, 5, 20])).toEqual([1, 1, 1]);
    expect(levels([ramp(2, 4, 0, 1)], 10, [0, 2, 3, 4, 9])).toEqual([
      1, 0, 0.5, 1, 1,
    ]);
  });

  it('comes back after a fade-out, but not after the sound has ended', () => {
    const fadeOut = [ramp(6, 10, 1, 0)];
    expect(levels(fadeOut, 20, [8, 9.98, 10, 15])).toEqual([0.5, 0.005, 1, 1]);
    expect(levels(fadeOut, 10, [8, 10, 10.5, 99])).toEqual([0.5, 0, 0, 0]);
  });

  it('takes the quieter one where ramps overlap', () => {
    const both = [ramp(0, 10, 0, 1), ramp(0, 10, 1, 0)];
    expect(levels(both, 20, [0, 2.5, 5, 7.5])).toEqual([0, 0.25, 0.5, 0.25]);
  });

  it('never jumps', () => {
    const points = getCurvePoints(
      [
        ramp(0, 3, 0, 1),
        ramp(3, 5, 0, 1),
        ramp(4, 8, 1, 0.2),
        ramp(8, 9, 1, 0),
      ],
      20,
    );
    for (const [i, point] of points.slice(1).entries()) {
      const steepness =
        Math.abs(point.level - points[i].level) / (point.time - points[i].time);
      expect(steepness).toBeLessThanOrEqual(1 / JUMP_SECONDS + 1);
    }
  });

  it('is as calculated directly, whatever overlaps', () => {
    const random = createRandom(3);
    for (let round = 0; round < 200; round++) {
      const ramps = Array.from({ length: 1 + (round % 6) }, () => {
        const start = 10 * random();
        return ramp(start, start + 0.2 + 5 * random(), random(), random());
      });
      const points = getCurvePoints(ramps, 30);
      for (let i = 0; i < 30; i++) {
        const time = 16 * random();
        const isAtEdge = ramps.some(({ start, end }) =>
          [start, end].some((edge) => Math.abs(edge - time) <= JUMP_SECONDS),
        );
        if (isAtEdge) continue;
        const inside = ramps
          .filter(({ start, end }) => time > start && time < end)
          .map(
            ({ start, end, from, to }) =>
              from + ((time - start) / (end - start)) * (to - from),
          );
        const wanted = Math.min(1, ...inside);
        expect(getLevelAt(points, time)).toBeCloseTo(wanted, 6);
      }
    }
  });
});

describe('LevelPlayback', () => {
  it('schedules the level of the curve, from any position', () => {
    const random = createRandom(5);
    for (let round = 0; round < 100; round++) {
      const ramps = Array.from({ length: 4 }, () => {
        const start = 30 * random();
        return ramp(start, start + 0.2 + 9 * random(), random(), random());
      });
      const points = getCurvePoints(ramps, 60);
      const param = createParam();
      const [position, when] = [30 * random(), 100];
      const playback = new LevelPlayback([param], points, position, when);
      for (let now = when; now < when + 30; now++) playback.schedule(now);
      for (let i = 0; i < 30; i++) {
        const later = 0.02 + 30 * random();
        const wanted = getLevelAt(points, position + later);
        expect(param.getLevel(when + later)).toBeCloseTo(wanted, 5);
      }
    }
  });

  it('schedules only what comes next, and always something', () => {
    const ramps = Array.from({ length: 100 }, (_, i) => ramp(i, i + 0.9, 0, 1));
    const param = createParam();
    const points = getCurvePoints(ramps, 200);
    const playback = new LevelPlayback([param], points, 0, 0);
    expect(param.events.length).toBeLessThan(40);
    for (let now = 0; now < 150; now++) {
      playback.schedule(now);
      expect(param.events.at(-1)!.time).toBeGreaterThan(now + 1);
    }
  });

  it('stays where it was stopped, and goes on without a jump', () => {
    const param = createParam();
    const points = getCurvePoints([ramp(0, 10, 0, 1)], 20);
    const playback = new LevelPlayback([param], points, 0, 0);
    playback.stop(5);
    expect(param.getLevel(4)).toBeCloseTo(0.4);
    expect(param.getLevel(50)).toBeCloseTo(0.5);

    new LevelPlayback([param], points, 1, 60, () => 0.5);
    expect(param.getLevel(60 - JUMP_SECONDS)).toBeCloseTo(0.5);
    expect(param.getLevel(60)).toBeCloseTo(0.1);
    expect(param.getLevel(65)).toBeCloseTo(0.6);
  });
});

type Event = { time: number; level: number; isRamp: boolean };

/** Does what a browser makes of these calls. */
function createParam() {
  let events: Event[] = [];
  const add = (level: number, time: number, isRamp: boolean) => {
    events = [...events, { time, level, isRamp }].sort(
      (a, b) => a.time - b.time,
    );
  };
  return {
    value: 1,
    get events() {
      return events;
    },
    setValueAtTime: (level: number, time: number) => add(level, time, false),
    linearRampToValueAtTime: (level: number, time: number) =>
      add(level, time, true),
    cancelScheduledValues: (from: number) => {
      events = events.filter(({ time }) => time < from);
    },
    getLevel: (time: number) => {
      const before = events.findLast((event) => event.time <= time);
      const after = events.find((event) => event.time > time);
      const { level, time: from } = before ?? { level: 1, time: 0 };
      if (!after?.isRamp) return level;
      return (
        level + ((time - from) / (after.time - from)) * (after.level - level)
      );
    },
  } as unknown as AudioParam & {
    events: Event[];
    getLevel: (time: number) => number;
  };
}

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
