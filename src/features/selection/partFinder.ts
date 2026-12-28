// What the timeline asks the edit sheet, which knows the parts of the song.
// Without a sheet that selects, nobody answers, and the timeline scrolls and
// zooms as it does otherwise (spec 014, decision 2).

export type PartFinder = {
  /** Where a swipe that ends near `time` rests, or null to let it be. */
  findRest: (time: number) => number | null;
  /** The user has zoomed, and sees this many seconds of what was heard. */
  onZoom: (history: number) => void;
};

let partFinder: PartFinder | null = null;

export function getPartFinder(): PartFinder | null {
  return partFinder;
}

/** Returns how to take it back. */
export function registerPartFinder(finder: PartFinder): () => void {
  partFinder = finder;
  return () => {
    if (partFinder === finder) partFinder = null;
  };
}
