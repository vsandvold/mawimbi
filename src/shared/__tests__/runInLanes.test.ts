import { expect, it } from 'vitest';
import runInLanes from '../runInLanes';

it('does every item once, in order, and no more than so many at a time', async () => {
  const started: number[] = [];
  let running = 0;
  let most = 0;
  await runInLanes([5, 1, 3, 1, 2], 2, async (ms) => {
    started.push(ms);
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, ms));
    running--;
  });
  expect(started).toEqual([5, 1, 3, 1, 2]);
  expect(most).toBe(2);
  expect(running).toBe(0);
});
