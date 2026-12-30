/**
 * Writes a project straight to the storage, so that a test can open one with
 * settings that take many steps on the screen, or that have no control there.
 */
import { readFileSync } from 'fs';
import type { Page } from '@playwright/test';
import type { Curves } from '../../src/features/tracks/curves';
import type { EffectAmounts } from '../../src/features/tracks/EffectsChain';
import type { Track } from '../../src/features/tracks/types';

type SeedTrack = Partial<Omit<Track, 'trackId' | 'index'>> & {
  /** From `makeWavFixture`. */
  file: string;
};

type SeedProject = {
  id: string;
  title: string;
  tracks: SeedTrack[];
  mixEffects?: EffectAmounts;
  mixCurves?: Curves;
};

/** Track ids are `track-0`, `track-1` and so on. Leaves the page at home. */
export async function seedProject(
  page: Page,
  { id, title, tracks, mixEffects, mixCurves }: SeedProject,
): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    async ({ id, title, tracks, mixEffects, mixCurves }) => {
      const modulePath = '/src/features/storage/ProjectStorageService.ts';
      const storage: typeof import('../../src/features/storage/ProjectStorageService') =
        await import(/* @vite-ignore */ modulePath);
      for (const [index, { audio }] of tracks.entries()) {
        const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
        await storage.saveAudioData(`track-${index}`, bytes.buffer);
      }
      const now = Date.now();
      await storage.saveProject({
        id,
        title,
        tracks: tracks.map(({ track }, index) => ({
          color: { r: 77, g: 238, b: 234 },
          fileName: `track ${index}.wav`,
          startTime: 0,
          volume: 100,
          ...track,
          trackId: `track-${index}`,
          index,
        })),
        mixEffects,
        mixCurves,
        nextColorId: 0,
        nextIndex: tracks.length,
        createdAt: now,
        updatedAt: now,
      });
    },
    {
      id,
      title,
      tracks: tracks.map(({ file, ...track }) => ({
        track,
        audio: readFileSync(file).toString('base64'),
      })),
      mixEffects,
      mixCurves,
    },
  );
}
