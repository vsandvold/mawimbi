/** Does the same with each item, in order, `laneCount` of them at a time. */
export default async function runInLanes<T>(
  items: readonly T[],
  laneCount: number,
  job: (item: T) => Promise<void>,
): Promise<void> {
  // All lanes take from the one iterator.
  const waiting = items.values();
  const runLane = async () => {
    for (const item of waiting) await job(item);
  };
  await Promise.all(Array.from({ length: laneCount }, runLane));
}
