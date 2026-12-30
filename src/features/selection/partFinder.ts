// What the timeline asks the edit sheet, which knows the parts of the song.
// Without a sheet that selects, nobody answers, and the timeline scrolls and
// zooms as it does otherwise (spec 014, decision 2).

/** Where the beam rests to show a part, and how much has to be in view. */
export type PartView = { time: number; seconds: number };

export type PartFinder = {
  /** Where a swipe that ends near `time` rests, or null to let it be. */
  findRest: (time: number) => number | null;
  /** What shows all that is selected, or null to leave the view as it is. */
  findView: () => PartView | null;
  /** The sheet has opened on a view with this many seconds in it. */
  onOpen: (history: number) => void;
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
