/**
 * Reads state through the dev-only `window.__mawimbi` bridge (mawimbi#480,
 * `src/global.d.ts`/`AudioService.ts`) — worker-produced data (e.g.
 * transcribed melody notes) with no DOM/CSS surface a rect or pixel check
 * could observe.
 */
import type { Page } from '@playwright/test';
import type { MelodyData } from '../../src/features/transcription/MelodyExtractor';
import type { RhythmData } from '../../src/features/rhythm/RhythmAnalyser';
import { expect } from '../fixtures';

// Measured real transcription at ~6-11s per upload (kb/verification.md);
// timeout stays well under Playwright's 30s default per-test timeout so a
// genuine miss fails with this poll's own diagnostic, not a generic test
// timeout with the assertion mid-flight.
const MELODY_POLL_TIMEOUT_MS = 20_000;
const MELODY_POLL_INTERVAL_MS = 500;

// Rhythm extraction runs essentia's RhythmExtractor2013 + OnsetRate as one
// worker round-trip (spec 008 milestone 1) — not yet measured against a
// production-length fixture, so this starts generous like melody's.
const RHYTHM_POLL_TIMEOUT_MS = 20_000;
const RHYTHM_POLL_INTERVAL_MS = 500;

// Melody (Basic Pitch) is the slow one — ~10 s on a 2 s fixture in this
// sandbox, and it shares its worker with everything else.
const BACKGROUND_ANALYSIS_POLL_TIMEOUT_MS = 60_000;
const BACKGROUND_ANALYSIS_POLL_INTERVAL_MS = 250;

export async function getFirstTrackId(page: Page): Promise<string> {
  const trackId = await page
    .locator('.string-mode__track')
    .first()
    .getAttribute('data-track-id');
  if (!trackId) throw new Error('track id not found on the timeline');
  return trackId;
}

/**
 * Reads the real `Tone.Transport` position (issue #476) — a pinch-zoom test
 * would otherwise have to re-derive it from scroll position and zoom,
 * exactly the fragile pixel-math proxy this bridge exists to avoid, and
 * pixelsPerSecond changing mid-gesture is the whole point of that test.
 */
export async function getEngineTime(page: Page): Promise<number> {
  const time = await page.evaluate(() =>
    window.__mawimbi?.playback.getEngineTime(),
  );
  if (time === undefined) {
    throw new Error('window.__mawimbi.playback is unavailable');
  }
  return time;
}

/**
 * Polls until melody extraction has produced at least one note for
 * `trackId`, then returns it. Captures the melody from inside the poll
 * callback itself rather than re-reading it afterwards, so there is no
 * second round-trip and no window where the entry could have changed
 * between the poll succeeding and a follow-up read.
 */
export async function waitForMelody(
  page: Page,
  trackId: string,
): Promise<MelodyData> {
  let melody: MelodyData | undefined;

  await expect
    .poll(
      async () => {
        melody = await page.evaluate(
          (id) => window.__mawimbi?.trackAnalysis.getMelody(id),
          trackId,
        );
        return melody?.notes.length ?? 0;
      },
      { timeout: MELODY_POLL_TIMEOUT_MS, intervals: [MELODY_POLL_INTERVAL_MS] },
    )
    .toBeGreaterThan(0);

  return melody!;
}

/**
 * Polls until rhythm extraction has produced at least one tick for
 * `trackId`, then returns it — the rhythm analog of `waitForMelody`, same
 * capture-inside-the-poll shape (no second round trip after the poll
 * succeeds).
 */
export async function waitForRhythm(
  page: Page,
  trackId: string,
): Promise<RhythmData> {
  let rhythm: RhythmData | undefined;

  await expect
    .poll(
      async () => {
        rhythm = await page.evaluate(
          (id) => window.__mawimbi?.trackAnalysis.getRhythm(id),
          trackId,
        );
        return rhythm?.ticks.length ?? 0;
      },
      { timeout: RHYTHM_POLL_TIMEOUT_MS, intervals: [RHYTHM_POLL_INTERVAL_MS] },
    )
    .toBeGreaterThan(0);

  return rhythm!;
}

/**
 * Waits until both background analyses a fresh upload kicks off — melody
 * (Basic Pitch) and rhythm (essentia) — have finished for `trackId`.
 *
 * Both run in the worker that a live effects preview needs, too. A test that
 * starts interacting while they are still running races them for one thread:
 * melody can take ~10 s and rhythm ~4 s of it (mawimbi#577).
 *
 * Presence, not content: `getMelody`/`getRhythm` return their (possibly
 * empty) result object once extraction commits, so this works for fixtures
 * that legitimately yield no notes — unlike `waitForMelody`, which polls
 * for `notes.length > 0` and would hang forever on noise.
 */
export async function waitForBackgroundAnalysis(
  page: Page,
  trackId: string,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate((id) => {
          const cache = window.__mawimbi?.trackAnalysis;
          return Boolean(cache?.getMelody(id)) && Boolean(cache?.getRhythm(id));
        }, trackId),
      {
        timeout: BACKGROUND_ANALYSIS_POLL_TIMEOUT_MS,
        intervals: [BACKGROUND_ANALYSIS_POLL_INTERVAL_MS],
      },
    )
    .toBe(true);
}

/** The effects that the committed analysis was made with. */
export function getEffectsHash(
  page: Page,
  trackId: string,
): Promise<string | undefined> {
  return page.evaluate(
    (id) => window.__mawimbi!.trackAnalysis.get(id)?.effectsParamsHash,
    trackId,
  );
}

/**
 * The transport's time and the wall clock, read at the same instant. Two of
 * these tell a seek from time that passed, however long the page took to
 * answer.
 */
export async function getEngineAndWallTime(
  page: Page,
): Promise<{ engineTime: number; wallTime: number }> {
  return page.evaluate(() => ({
    engineTime: window.__mawimbi!.playback.getEngineTime(),
    wallTime: performance.now() / 1000,
  }));
}
