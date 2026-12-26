export const COUNT_IN_BEATS = 4;
/** Without a beat to follow, 120 BPM. */
const DEFAULT_INTERVAL_S = 0.5;

/**
 * When to count, in project seconds, so that every count falls on a beat of
 * the lead-in and the next one would be due where the recording starts.
 * Counts can be negative, near the start of the project.
 *
 * The recording can start anywhere, not only on a beat. The last count then
 * comes half a beat to a beat and a half before it, never right before it.
 */
export function planCountIn(
  beats: readonly number[],
  position: number,
): number[] {
  const after = beats.findIndex((beat) => beat > position);
  const next = after === -1 ? beats.length - 1 : Math.max(1, after);
  const hasBeat = beats.length > 1;
  const interval = hasBeat ? beats[next] - beats[next - 1] : DEFAULT_INTERVAL_S;
  const beat = hasBeat ? beats[next] : position;

  const toPosition = (position - beat) / interval;
  const last = beat + Math.ceil(toPosition - 1.5) * interval;
  return Array.from(
    { length: COUNT_IN_BEATS },
    (_, i) => last - (COUNT_IN_BEATS - 1 - i) * interval,
  );
}
