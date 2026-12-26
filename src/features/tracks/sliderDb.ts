/** The mixer's fader curve: 100 is 0 dB (CLAUDE.md, "Volume slider"). */
export function sliderToDb(value: number): number {
  return 20 * Math.log((value + 1) / 101);
}
