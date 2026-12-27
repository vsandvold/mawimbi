// Where notes were taken out of the song, so that one can step to them and put
// them back (spec 013). A clip that is gone does not say where it was, but the
// notes that were beside it in the recording do.

/** How far a note is from its place in the recording, in seconds. */
type Displacement = number;
export type Gap = { index: number; shift: Displacement };

/** That one note beside it was moved on its own must not hide a gap. */
const NEIGHBOURS = 4;
const SAME_S = 0.001;

/**
 * `heard` has the displacements of each note of the recording, one for each
 * time that it is heard. A note is missing where some of those before and
 * after it are heard at one displacement, and it is not. Where time was taken
 * out of the song, those before and after it disagree, and nothing is missing.
 */
export function findGaps(
  heard: readonly (readonly Displacement[])[],
  homeShift: Displacement,
): Gap[] {
  const isAllSilent = heard.every((places) => places.length === 0);
  if (isAllSilent)
    return heard.map((_, index) => ({ index, shift: homeShift }));
  return heard.flatMap((places, index) => {
    const before = findNear(heard, homeShift, index, -1);
    const after = findNear(heard, homeShift, index, 1);
    const hasBoth = before.length > 0 && after.length > 0;
    const expected = hasBoth
      ? unique(before).filter((shift) => includes(after, shift))
      : findUsual([...before, ...after]);
    return withoutMoved(expected, places).map((shift) => ({ index, shift }));
  });
}

/** Where a note was moved on its own, it is not missing where it was. */
function withoutMoved(
  expected: Displacement[],
  places: readonly Displacement[],
): Displacement[] {
  const missing = expected.filter((shift) => !includes(places, shift));
  for (const place of places) {
    if (missing.length === 0 || includes(expected, place)) continue;
    const distances = missing.map((shift) => Math.abs(shift - place));
    missing.splice(distances.indexOf(Math.min(...distances)), 1);
  }
  return missing;
}

/**
 * Of the nearest notes on one side that are heard at all. One that is alone at
 * its displacement was moved or repeated on its own, and says nothing.
 */
function findNear(
  heard: readonly (readonly Displacement[])[],
  homeShift: Displacement,
  index: number,
  step: -1 | 1,
): Displacement[] {
  const near: (readonly Displacement[])[] = [];
  for (let i = index + step; heard[i] && near.length < NEIGHBOURS; i += step) {
    if (heard[i].length > 0) near.push(heard[i]);
  }
  if (near.length === 1) return [...near[0]];
  const isShared = (shift: Displacement) =>
    near.filter((places) => includes(places, shift)).length > 1;
  return near
    .flat()
    .filter((shift) => includes([homeShift], shift) || isShared(shift));
}

/** At the beginning and the end of the recording, one side has to do. */
function findUsual(near: Displacement[]): Displacement[] {
  const count = (shift: Displacement) =>
    near.filter((other) => includes([other], shift)).length;
  const most = Math.max(...near.map(count));
  return unique(near.filter((shift) => count(shift) === most));
}

function unique(shifts: Displacement[]): Displacement[] {
  return shifts.filter((shift, i) => !includes(shifts.slice(0, i), shift));
}

function includes(shifts: readonly Displacement[], shift: Displacement) {
  return shifts.some((other) => Math.abs(other - shift) < SAME_S);
}
