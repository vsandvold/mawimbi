import { describe, expect, it } from 'vitest';
import { checkMixCurves, checkTrackCurves } from '../../project/checkCurves';
import {
  type Curves,
  getCurvePoints,
  getLevelAt,
  type Ramp,
} from '../../tracks/curves';
import { type Span } from '../arrangeParts';
import {
  addFade,
  clearCurves,
  clearFades,
  copyTimeOfCurves,
  getMixFadeSpan,
  getFadeSeconds,
  moveTimeOfCurves,
  placeCurves,
  pasteCurves,
  pasteTimeOfCurves,
  removeTimeOfCurves,
  repeatCurves,
  repeatTimeOfCurves,
  setFade,
  stretchCurves,
  trimCurves,
} from '../curves';

const ramp = (start: number, end: number, from = 0, to = 1): Ramp => ({
  id: `${start}`,
  start,
  end,
  from,
  to,
});
const volume = (...ramps: Ramp[]): Curves => ({ volume: ramps });
const times = (curves: Curves | null) =>
  (curves?.volume ?? []).map(({ start, end }) => [start, end]);
const span = (start: number, end: number): Span => ({ start, end });

describe('a fade', () => {
  const part = span(8, 16);

  it('comes and goes without a trace, in both directions at once', () => {
    const fadeIn = setFade(undefined, 'volume', part, 'in', 2);
    const both = setFade(fadeIn, 'volume', part, 'out', 8);
    expect(times(both)).toEqual([
      [8, 10],
      [8, 16],
    ]);
    const seconds = (curves: Curves | null, kind: 'in' | 'out') =>
      getFadeSeconds(curves, 'volume', part, kind);
    expect(seconds(both, 'in')).toBe(2);
    expect(seconds(both, 'out')).toBe(8);
    expect(seconds(fadeIn, 'out')).toBe(0);
    expect(getFadeSeconds(both, 'partVolume', part, 'in')).toBe(0);
    const rest = setFade(both, 'volume', part, 'out', 0);
    expect(rest).toEqual(fadeIn);
    expect(setFade(rest, 'volume', part, 'in', 0)).toBeNull();
  });

  it('that goes on beyond a part is not that of the part', () => {
    const long = addFade(undefined, 'volume', span(0, 16), 'out');
    expect(getFadeSeconds(long, 'volume', part, 'out')).toBe(0);
    expect(getFadeSeconds(long, 'volume', span(0, 16), 'out')).toBe(16);
  });

  it('takes the place of one that is silent at the same time', () => {
    const long = addFade(undefined, 'volume', span(0, 16), 'out');
    const short = addFade(long, 'volume', part, 'out');
    expect(times(short)).toEqual([[8, 16]]);
    expect(times(addFade(short, 'volume', span(4, 12), 'out'))).toHaveLength(2);
  });

  it('is taken away by any part of it, if the agent says so', () => {
    const curves = volume(ramp(0, 4), ramp(10, 20, 1, 0));
    expect(times(clearFades(curves, span(18, 30), null))).toEqual([[0, 4]]);
    expect(clearFades(curves, span(5, 9), null)).toBe(curves);
    expect(clearFades(curves, span(0, 30), 'in')).toEqual(
      volume(ramp(10, 20, 1, 0)),
    );
  });

  it('of the mix ends just before the next beat, or with the song', () => {
    expect(getMixFadeSpan(span(0, 4), 30)).toEqual(span(0, 3.99));
    expect(getMixFadeSpan(span(20, 29.95), 30)).toEqual(span(19.99, 30));
  });
});

describe('when the song is rearranged', () => {
  // Inside of the part, before it, after it, and over all of the song.
  const curves = volume(
    ramp(1, 2),
    ramp(8.01, 9),
    ramp(20, 22),
    ramp(0, 40, 1, 0),
  );
  const part = span(8, 12);

  it('goes with the time that is removed', () => {
    expect(times(removeTimeOfCurves(curves, part))).toEqual([
      [0, 36],
      [1, 2],
      [16, 18],
    ]);
  });

  it('still ends in silence when its end is removed', () => {
    const fadeOut = volume(ramp(10, 20, 1, 0));
    expect(times(removeTimeOfCurves(fadeOut, span(16, 20)))).toEqual([
      [10, 16],
    ]);
    expect(times(removeTimeOfCurves(fadeOut, span(4, 13)))).toEqual([[4, 11]]);
  });

  it('is repeated with its part, and the longer one gets longer', () => {
    const repeated = repeatTimeOfCurves(curves, part, 2);
    expect(times(repeated)).toEqual([
      [0, 48],
      [1, 2],
      [8.01, 9],
      [12.01, 13],
      [16.009999999999998, 17],
      [28, 30],
    ]);
    expect(checkMixCurves(repeated)).toBeNull();
  });

  it('is copied with its part', () => {
    expect(times(copyTimeOfCurves(curves, part, 0))).toEqual([
      [0.009999999999999787, 1],
      [4, 44],
      [5, 6],
      [12.01, 13],
      [24, 26],
    ]);
  });

  it('moves with its part, and what is between closes up', () => {
    expect(times(moveTimeOfCurves(curves, part, 0))).toEqual([
      [0, 40],
      [0.009999999999999787, 1],
      [5, 6],
      [20, 22],
    ]);
    expect(times(moveTimeOfCurves(curves, part, 24))).toEqual([
      [0, 40],
      [1, 2],
      [16, 18],
      [20.009999999999998, 21],
    ]);
    expect(moveTimeOfCurves(curves, part, 10)).toBe(curves);
  });
});

describe('when something is pasted', () => {
  const part = span(8, 12);
  const copied = volume(ramp(8, 12));

  it('brings the fades that it had when it was copied', () => {
    expect(times(pasteTimeOfCurves(null, copied, part, 20))).toEqual([
      [20, 24],
    ]);
    const there = volume(ramp(20, 24, 1, 0), ramp(30, 34, 1, 0));
    expect(times(pasteTimeOfCurves(there, copied, part, 20))).toEqual([
      [20, 24],
      [24, 28],
      [34, 38],
    ]);
    const place = { shift: 12, isAdded: false };
    expect(times(pasteCurves(there, copied, part, place))).toEqual([
      [20, 24],
      [30, 34],
    ]);
  });

  it('stores nothing if there is no fade', () => {
    expect(pasteTimeOfCurves(null, null, part, 20)).toBeNull();
    const place = { shift: 12, isAdded: false };
    expect(pasteCurves(undefined, null, part, place)).toBeNull();
  });
});

describe('when a track is rearranged', () => {
  const curves = volume(ramp(0, 40), ramp(8, 10), ramp(20, 21));
  const part = span(8, 12);

  it('moves with what it lies in, or stays with a copy of it', () => {
    const place = { shift: 12, isCopy: false, isAdded: true };
    const moved = placeCurves(curves, part, place);
    expect(times(moved)).toEqual([
      [0, 40],
      [20, 21],
      [20, 22],
    ]);
    const copied = placeCurves(curves, part, {
      ...place,
      isCopy: true,
      isAdded: false,
    });
    expect(times(copied)).toEqual([
      [0, 40],
      [8, 10],
      [20, 22],
    ]);
    expect(checkTrackCurves(copied)).toBeNull();
  });

  it('is repeated, removed and stretched with it', () => {
    expect(times(repeatCurves(curves, part, 4, 3))).toEqual([
      [0, 40],
      [8, 10],
      [12, 14],
      [16, 18],
      [20, 22],
    ]);
    expect(times(clearCurves(curves, part))).toEqual([
      [0, 40],
      [20, 21],
    ]);
    expect(times(stretchCurves(curves, part, 2))).toEqual([
      [0, 40],
      [8, 12],
      [20, 21],
    ]);
  });

  it('stays at the end of a track that is trimmed', () => {
    const fadeOut = volume(ramp(2, 3), ramp(10, 14, 1, 0));
    expect(times(trimCurves(fadeOut, span(0, 14), span(0, 12)))).toEqual([
      [2, 3],
      [8, 12],
    ]);
    expect(times(trimCurves(fadeOut, span(0, 14), span(0, 20)))).toEqual([
      [2, 3],
      [16, 20],
    ]);
    const all = volume(ramp(0, 14, 1, 0));
    expect(times(trimCurves(all, span(0, 14), span(4, 14)))).toEqual([[4, 14]]);
  });
});

it('nothing is stored anew if nothing changed', () => {
  const curves = volume(ramp(1, 2));
  const later = span(8, 12);
  expect(removeTimeOfCurves(curves, later)).toBe(curves);
  expect(repeatTimeOfCurves(curves, later, 1)).toBe(curves);
  expect(copyTimeOfCurves(curves, later, 20)).toBe(curves);
  expect(clearCurves(curves, later)).toBe(curves);
  expect(removeTimeOfCurves(undefined, later)).toBeNull();
});

/** Each moment of the song is known by the time that it had before. */
const EDITS: [
  string,
  (part: Span, to: number) => (time: number) => number | null,
  (curves: Curves, part: Span, to: number) => Curves | null,
][] = [
  [
    'remove',
    ({ start, end }) =>
      (time) =>
        time < start ? time : time + end - start,
    (curves, part) => removeTimeOfCurves(curves, part),
  ],
  [
    'repeat',
    ({ start, end }) =>
      (time) =>
        time < end ? time : time - (end - start),
    (curves, part) => repeatTimeOfCurves(curves, part, 1),
  ],
  [
    'move earlier',
    ({ start, end }, to) =>
      (time) => {
        const target = Math.min(to, start);
        const length = end - start;
        if (time < target || time >= end) return time;
        return time < target + length ? time - target + start : time - length;
      },
    (curves, part, to) =>
      moveTimeOfCurves(curves, part, Math.min(to, part.start)),
  ],
];

it.each(EDITS)(
  '%s: every moment keeps its level, where no fade was cut',
  (_, getTimeBefore, change) => {
    const random = createRandom(7);
    for (let round = 0; round < 300; round++) {
      const start = 2 + Math.floor(20 * random());
      const part = span(start, start + 1 + Math.floor(8 * random()));
      const to = Math.floor(start * random());
      const edges = [0, to, part.start, part.end, 60];
      // Each lies between two of the edges.
      const ramps = Array.from({ length: 6 }, () => {
        const i = Math.floor(4 * random());
        const length = edges[i + 1] - edges[i];
        const from = edges[i] + (length / 2) * random();
        const end = from + 0.1 + (length / 2 - 0.1) * random();
        return { ...ramp(from, end, random(), random()), id: `${random()}` };
      }).filter((made) => edges.every((e) => made.end <= e || made.start >= e));
      const before = getCurvePoints(ramps, 99);
      const changed = change(volume(...ramps), part, to);
      expect(changed === null ? null : checkMixCurves(changed)).toBeNull();
      const after = getCurvePoints(changed?.volume ?? [], 99);
      for (let time = 0.255; time < 60; time += 0.5) {
        const wanted = getLevelAt(before, getTimeBefore(part, to)(time)!);
        const isAtEdge = [...before, ...after].some(
          (point) =>
            Math.abs(point.time - time) < 0.02 ||
            Math.abs(point.time - getTimeBefore(part, to)(time)!) < 0.02,
        );
        if (!isAtEdge) expect(getLevelAt(after, time)).toBeCloseTo(wanted, 5);
      }
    }
  },
);

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
