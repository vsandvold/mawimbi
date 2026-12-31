import { findSungParts, MAX_PART_S } from '../findSungParts';

const RATE = 1000;

/** Pairs of seconds and level. */
function record(...stretches: [number, number][]): Float32Array {
  const samples = stretches.flatMap(([seconds, level]) =>
    Array.from({ length: seconds * RATE }, (_, i) =>
      i % 2 === 0 ? level : -level,
    ),
  );
  return Float32Array.from(samples);
}

const round = (spans: { start: number; end: number }[]) =>
  spans.map(({ start, end }) => [+start.toFixed(1), +end.toFixed(1)]);

it('finds none in silence and in noise', () => {
  expect(findSungParts(record([60, 0]), RATE)).toEqual([]);
  expect(findSungParts(record([60, 0.0005]), RATE)).toEqual([]);
  expect(findSungParts(new Float32Array(0), RATE)).toEqual([]);
});

it('leaves out long silences, and keeps the pauses of a verse', () => {
  const samples = record(
    [10, 0],
    [4, 0.5],
    [2, 0],
    [4, 0.5],
    [20, 0],
    [5, 0.5],
  );
  expect(round(findSungParts(samples, RATE))).toEqual([
    [9.7, 20.3],
    [39.7, 45],
  ]);
});

it('hears a quiet recording as well', () => {
  const samples = record([10, 0.0001], [5, 0.01], [10, 0.0001]);
  expect(round(findSungParts(samples, RATE))).toEqual([[9.7, 15.3]]);
});

it('cuts what goes on where it is quietest', () => {
  const samples = record([24, 0.5], [0.2, 0.1], [40, 0.5]);
  const parts = findSungParts(samples, RATE);
  expect(parts[0].end).toBeCloseTo(24.1, 0);
  expect(parts[0].end).toBeGreaterThan(24);
  expect(parts[0].end).toBeLessThan(24.2);
  // Nothing is lost between them, and none is too long.
  expect(parts[0].start).toBe(0);
  expect(parts.at(-1)!.end).toBeCloseTo(64.2);
  for (const [i, { start, end }] of parts.entries()) {
    expect(end - start).toBeLessThanOrEqual(MAX_PART_S + 0.001);
    if (i > 0) expect(start).toBe(parts[i - 1].end);
  }
});
