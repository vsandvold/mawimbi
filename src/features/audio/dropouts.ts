// Moments in which the browser could not work out the sound in time. A user
// only hears a crackle, and a phone has no devtools, so they are logged and
// counted for the log overlay.

/** The part of `AudioContext.playbackStats` that is used here. */
type PlaybackStats = {
  readonly underrunEvents: number;
  readonly underrunDuration: number;
};

export type Dropouts = { count: number; seconds: number };

/** The browser itself renews its numbers about once a second. */
const CHECK_INTERVAL_MS = 1000;
const MS_PER_SECOND = 1000;

/** Null where the browser does not say: in 2026, that is all but Chromium. */
export function readDropouts(context: AudioContext): Dropouts | null {
  const { playbackStats } = context as { playbackStats?: PlaybackStats };
  if (!playbackStats) return null;
  return {
    count: playbackStats.underrunEvents,
    seconds: playbackStats.underrunDuration,
  };
}

/** Writes each one to the log, next to what the app did at the time. */
export function logDropouts(context: AudioContext): void {
  if (!readDropouts(context)) {
    console.log('This browser does not tell when sound drops out');
    return;
  }
  let logged = 0;
  setInterval(() => {
    const { seconds } = readDropouts(context)!;
    if (seconds <= logged) return;
    console.warn(`Sound dropped out for ${formatMs(seconds - logged)}`);
    logged = seconds;
  }, CHECK_INTERVAL_MS);
}

export function formatDropouts(dropouts: Dropouts | null): string {
  if (!dropouts) return 'Dropouts not told by this browser';
  if (dropouts.count === 0) return 'No dropouts';
  return `Dropouts ${dropouts.count}, ${formatMs(dropouts.seconds)}`;
}

const formatMs = (seconds: number) =>
  `${Math.round(seconds * MS_PER_SECOND)} ms`;
