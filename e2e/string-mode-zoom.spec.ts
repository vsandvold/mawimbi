/**
 * Spec 014, step 2: zooming out goes on to everything heard so far, never shows
 * what is ahead, and changes nothing from the default zoom inwards.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { perceptsOf } from './helpers/percepts';
import type { SeedNote } from './helpers/seedAnalysis';
import { seedSong } from './helpers/seedSong';
import {
  passFrames,
  readStage,
  seekAndDraw,
  waitForRibbons,
} from './helpers/stringMode';

test.use({ viewport: { width: 390, height: 844 } });

test.describe('String mode zoom', () => {
  // Taken from the renderer as it was before it could look further back.
  test('from the default zoom inwards, the picture is what it was', async ({
    page,
  }) => {
    await seedSong(page, 'band', band());
    await page.goto('/project/band');
    await waitForRibbons(page, 3);
    // The chords wait for their notes, one ribbon each.
    await expect
      .poll(async () => (await readStage(page)).layers.length)
      .toBe(18);

    for (const pixelsPerSecond of [200, 800]) {
      await setZoom(page, pixelsPerSecond);
      // On a drum hit, and right after a page of the texture.
      for (const time of [10.06, 25.9]) {
        await seekAndDraw(page, time);
        await passFrames(page, 3);
        // Another processor may round the last bit differently.
        expect(await readPng(page)).toMatchSnapshot(
          `${pixelsPerSecond}-${time}.png`,
          { threshold: 0.02, maxDiffPixels: 0 },
        );
      }
    }
  });
});

const BAND_SECONDS = 30;

/** A melody with vibrato, chords, and drums. */
function band() {
  const melody = perceptsOf(BAND_SECONDS, (time) =>
    time % 4 > 3.4
      ? null
      : {
          midi:
            66 +
            ((Math.floor(time * 2) * 5) % 12) +
            0.3 * Math.sin(2 * Math.PI * 5 * time),
          loudness: 1 - (time % 0.5),
          sharpness: 0.6,
        },
  );
  for (let i = 0; i < melody.count; i += 20) melody.attack[i] = 1;

  const chords: SeedNote[] = Array.from({ length: BAND_SECONDS / 2 }, (_, i) =>
    [48, 52, 55].map((midi) => ({
      midi: midi + (i % 3),
      start: 2 * i,
      seconds: 1.7,
    })),
  ).flat();
  const strummed = perceptsOf(BAND_SECONDS, (time) => ({
    midi: 48 + (Math.floor(time / 2) % 3),
    loudness: 0.7 * (1 - (time % 2) / 2.2),
    sharpness: 0.3,
  }));

  const drums = perceptsOf(BAND_SECONDS, (time) => ({
    midi: time % 1 < 0.5 ? 36 : 60,
    loudness: Math.exp(-(time % 0.5) / 0.08),
  }));
  drums.tonalness.fill(0);
  drums.noisiness.fill(1);
  for (let i = 0; i < drums.count; i += 20) drums.attack[i] = 1;

  return [
    { percepts: melody },
    { percepts: strummed, notes: chords },
    { percepts: drums, instrument: 'drums' as const },
  ];
}

/** To any zoom, also where buttons do not stop. */
async function setZoom(page: Page, pixelsPerSecond: number): Promise<void> {
  await page.evaluate(async (value) => {
    const modulePath = '/src/features/timeline/zoomSignals.ts';
    const zoom: typeof import('../src/features/timeline/zoomSignals') =
      await import(/* @vite-ignore */ modulePath);
    zoom.setZoom(value);
  }, pixelsPerSecond);
  await passFrames(page, 3);
}

/** The stage, pixel by pixel. */
async function readPng(page: Page): Promise<Buffer> {
  const url = await page
    .locator('.string-mode__canvas')
    .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL('image/png'));
  return Buffer.from(url.split(',')[1], 'base64');
}
