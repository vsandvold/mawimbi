/** A beat lights up within a frame or two, not at once: a jump would flicker. */
const RISE_S = 0.012;

/**
 * Light of the last beat, 0 to 1. It starts at the beat and never before,
 * because nothing in String mode announces what is to come.
 */
export function beatLight(
  beats: readonly number[],
  time: number,
  decay: number,
): number {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (beats[middle] <= time) low = middle + 1;
    else high = middle;
  }
  if (low === 0) return 0;
  const since = time - beats[low - 1];
  return Math.min(since / RISE_S, 1) * Math.exp(-since / decay);
}
