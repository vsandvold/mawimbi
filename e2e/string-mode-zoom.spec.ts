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
  beamX,
  countLit,
  passFrames,
  type Picture,
  readStage,
  pictureAt,
  readPicture,
  seekAndDraw,
  setZoom,
  waitForRibbons,
} from './helpers/stringMode';

test.use({ viewport: { width: 390, height: 844 } });

test.describe('String mode zoom', () => {
  // Taken from the renderer as it was before it could look further back.
  test('from the default zoom inwards, the picture is what it was', async ({
    page,
  }) => {
    // The toolbar was 20 px lower then, and the stage has to be as high.
    await page.setViewportSize({ width: 390, height: 864 });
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

  // Ends in the middle of what one frame of the coarser lines stands for.
  for (const { history, heardAgo } of [
    { history: 10, heardAgo: 5 },
    { history: 60, heardAgo: 30 },
    { history: 600, heardAgo: 30 },
  ]) {
    test(`${history} s back, what was heard shows, and what is to come does not`, async ({
      page,
    }) => {
      const now = history + 0.7;
      const ahead = 0.1;
      const [low, high] = [48, 84];
      const heard = perceptsOf(now + 20, (time) => {
        if (time > now + ahead) return { midi: high };
        const isBefore = time < now - heardAgo && time > now - heardAgo - 2;
        return isBefore ? { midi: low } : null;
      });
      await seedSong(page, 'tones', [{ percepts: heard }]);
      await page.goto('/project/tones');
      await waitForRibbons(page);
      await setZoom(page, zoomFor(history));
      expect(historyShown(await pictureAt(page, now))).toBeCloseTo(history, 1);

      const picture = await readPicture(page);
      const beam = beamX(picture);
      const placeOf = (ago: number) => beam * (1 - ago / history);
      const from = placeOf(heardAgo + 2);
      const to = placeOf(heardAgo);
      expect(countLit(picture, from - 3, to + 3)).toBeGreaterThan(10);
      expect(countLit(picture, to + 12, beam - 3)).toBe(0);
      expect(countLit(picture, beam + 3)).toBe(0);
      expect(countLit(picture, 0, from - 12)).toBe(0);

      // It does show once it was heard, or the test would prove nothing.
      const later = await pictureAt(page, now + 8);
      const reached = beamX(later) - 3;
      const share = 5 / history;
      expect(countLit(later, reached * (1 - share), reached)).toBeGreaterThan(
        10,
      );
    });
  }

  test('zooms out by its buttons until the whole song shows, and stays so', async ({
    page,
  }) => {
    const seconds = 120;
    await seedSong(page, 'song', [
      { percepts: perceptsOf(seconds, () => ({ midi: 60 })) },
    ]);
    await page.goto('/project/song');
    await waitForRibbons(page);
    const zoomOut = page.getByTitle('Zoom out');
    await expect(async () => {
      await zoomOut.click({ timeout: 100 }).catch(() => {});
      await expect(zoomOut).toBeDisabled({ timeout: 1 });
    }).toPass({ intervals: [10] });

    const picture = await pictureAt(page, seconds - 10);
    expect(historyShown(picture)).toBeGreaterThan(seconds);
    expect(historyShown(picture)).toBeLessThan(1.1 * seconds);

    await page.getByTitle('Play').click();
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeGreaterThan(seconds - 9);
    await page.getByTitle('Pause').click();
    expect(historyShown(await readPicture(page))).toBe(historyShown(picture));
  });
});

const BEAM_PX = 390 * 0.75;
const zoomFor = (history: number) => BEAM_PX / history;
const historyShown = ({ params }: Picture) => 2 * params.now * params.travel;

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

/** The stage, pixel by pixel. */
async function readPng(page: Page): Promise<Buffer> {
  const url = await page
    .locator('.string-mode__canvas')
    .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL('image/png'));
  return Buffer.from(url.split(',')[1], 'base64');
}
