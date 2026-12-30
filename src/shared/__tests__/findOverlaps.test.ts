import { expect, it } from 'vitest';
import { createOverlapFinder } from '../findOverlaps';

it('finds what comparing all of them would, in the same order', () => {
  const items = Array.from({ length: 200 }, (_, i) => {
    const start = (i * 37) % 101;
    return { start, end: start + ((i * 13) % 17) };
  });
  const find = createOverlapFinder(items, (item) => item);
  for (let start = -5; start < 125; start += 3) {
    const end = start + (start % 4 === 0 ? 0 : 6);
    expect(find({ start, end })).toEqual(
      items.filter((item) => item.start <= end && item.end >= start),
    );
  }
  expect(
    createOverlapFinder([], () => ({ start: 0, end: 0 }))({ start: 0, end: 9 }),
  ).toEqual([]);
});
