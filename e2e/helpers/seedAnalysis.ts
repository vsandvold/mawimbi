/**
 * Stores what the analysis would find, so that a test knows where the notes
 * are and need not wait for the models. Percepts are still made from the sound.
 */
import type { Page } from '@playwright/test';

export type SeedNote = { midi: number; start: number; seconds: number };

/** A certain note can be both: found, and found again by the stricter look. */
const CERTAIN = 0.9;
const TIME_RESOLUTION = 0.0116;

/** Beats are `beatSeconds` apart, from `firstBeat` to `seconds`. */
export async function seedAnalysis(
  page: Page,
  trackId: string,
  {
    notes,
    beatSeconds,
    seconds,
    firstBeat = 0,
  }: {
    notes: SeedNote[];
    beatSeconds: number;
    seconds: number;
    firstBeat?: number;
  },
): Promise<void> {
  const melodyNotes = notes.map(({ midi, start, seconds }) => ({
    midiNote: midi,
    startTime: start,
    endTime: start + seconds,
    confidence: CERTAIN,
  }));
  const ticks = Array.from(
    { length: Math.floor(seconds / beatSeconds) },
    (_, i) => firstBeat + i * beatSeconds,
  );
  await page.evaluate(
    async ({ trackId, melodyNotes, timeResolution, rhythm }) => {
      const modulePath = '/src/features/project/ProjectStorageService.ts';
      const storage: typeof import('../../src/features/project/ProjectStorageService') =
        await import(/* @vite-ignore */ modulePath);
      await storage.saveMelodyData({
        trackId,
        notes: melodyNotes,
        strictNotes: melodyNotes,
        timeResolution,
      });
      await storage.saveRhythmData({ trackId, ...rhythm });
    },
    {
      trackId,
      melodyNotes,
      timeResolution: TIME_RESOLUTION,
      rhythm: { bpm: 60 / beatSeconds, confidence: 4, ticks, onsets: ticks },
    },
  );
}
