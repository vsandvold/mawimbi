/** Enough for the longest view, 1.5 s, at the fastest tempo, 208 BPM. */
export const SHOWN_BEATS = 8;

/** Long enough ago to leave no light. */
const LONG_AGO_S = 1000;

const ages = new Float32Array(SHOWN_BEATS);

/**
 * Seconds since each of the last beats, the latest first. Runs on every frame,
 * so it always returns the same array.
 */
export function ageOfBeats(beats: readonly number[], time: number) {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (beats[middle] <= time) low = middle + 1;
    else high = middle;
  }
  for (let i = 0; i < SHOWN_BEATS; i++) {
    const beat = beats[low - 1 - i];
    ages[i] = beat === undefined ? LONG_AGO_S : time - beat;
  }
  return ages;
}
