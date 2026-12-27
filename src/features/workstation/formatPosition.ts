const SECONDS_PER_MINUTE = 60;

/** A time in the song, such as 1:02.5. */
export function formatPosition(time: number): string {
  // Rounded first, or 59.96 would become 0:60.0.
  const tenths = Math.round(time * 10);
  const minutes = Math.floor(tenths / (10 * SECONDS_PER_MINUTE));
  const seconds = (tenths / 10 - minutes * SECONDS_PER_MINUTE).toFixed(1);
  return `${minutes}:${seconds.padStart(4, '0')}`;
}
