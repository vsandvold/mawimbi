type Interval = { start: number; end: number };

/**
 * Finds those of `items` that overlap an interval, in the order given. A track
 * can have hundreds of clips and notes, and comparing each with each made the
 * panels Edit and Effects hang.
 */
export function createOverlapFinder<T>(
  items: readonly T[],
  getInterval: (item: T) => Interval,
): (interval: Interval) => T[] {
  const entries = items
    .map((item, index) => ({ item, index, ...getInterval(item) }))
    .sort((a, b) => a.start - b.start);
  const longest = entries.reduce(
    (max, { start, end }) => Math.max(max, end - start),
    0,
  );
  return ({ start, end }) => {
    const found = [];
    // None that begins earlier can reach `start`.
    for (let i = findFirst(entries, start - longest); i < entries.length; i++) {
      if (entries[i].start > end) break;
      if (entries[i].end >= start) found.push(entries[i]);
    }
    return found.sort((a, b) => a.index - b.index).map(({ item }) => item);
  };
}

/** The first that begins at `start` or later. */
function findFirst(entries: readonly Interval[], start: number): number {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (entries[middle].start < start) low = middle + 1;
    else high = middle;
  }
  return low;
}
