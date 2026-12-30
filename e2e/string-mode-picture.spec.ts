/**
 * Spec 010, milestones 3 and 4: what String mode draws, read back from its
 * canvas. Each check names the row of the spec's Verification table it proves.
 */
import {
  CLICK_120BPM_AUDIO,
  expect,
  makeWavFixture,
  SHORT_AUDIO,
  test,
  LONG_AUDIO,
  uploadAudioFile,
} from './fixtures';
import { CLICK_120BPM_TIMES } from './fixtures/rhythmGroundTruth.mjs';
import { BAND, BAND_SECONDS } from './helpers/bandFixture';
import { installGlCounters, readGlCounters } from './helpers/glCounters';
import { getFirstTrackId } from './helpers/mawimbiBridge';
import { perceptsOf } from './helpers/percepts';
import {
  beamX,
  centreOf,
  countLit,
  expectNotEmpty,
  expectStringMode,
  median,
  passFrames,
  pictureAt,
  pictureCanvases,
  readPicture,
  readStage,
  restoreWithPercepts,
  rowProfile,
  seekAndDraw,
  slideShare,
  STRING_PROJECT,
  type Picture,
  waitForRibbons,
} from './helpers/stringMode';

const FRAME_S = 1 / 30;
const LONG_TEST_MS = 120_000;
const RICH = [1, 0.5, 0.25];

// A phone, and at its real resolution: half a pixel is 2 % of a ribbon.
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

test.describe('String mode picture', () => {
  test('ribbons do not scroll', async ({ page }) => {
    test.setTimeout(LONG_TEST_MS);
    await page.goto(STRING_PROJECT);
    let tracks = 0;
    for (const part of Object.values(BAND)) {
      await uploadAudioFile(page, makeWavFixture(part));
      await waitForRibbons(page, ++tracks);
    }

    const left: number[] = [];
    const right: number[] = [];
    for (let time = 0.8; time < BAND_SECONDS - 0.2; time += 0.31) {
      const a = await pictureAt(page, time);
      const b = await pictureAt(page, time + FRAME_S);
      expectNotEmpty(a);
      left.push(slideShare(a, b, 0, beamX(a)));
      right.push(slideShare(a, b, beamX(a), a.width));
    }
    expect(median(left)).toBeLessThanOrEqual(0.25);
    expect(median(right)).toBeLessThanOrEqual(0.05);
  });

  test('nothing shows ahead of the beam', async ({ page }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, CLICK_120BPM_AUDIO);
    await waitForRibbons(page);

    const reach = 20;
    // One click sounds at 2.0 s and the next at 2.5 s.
    expectNotEmpty(await pictureAt(page, 2.01));
    for (const time of [1.9, 1.95, 2.01, 2.05, 2.2, 2.4, 2.48]) {
      const picture = await pictureAt(page, time);
      const from = beamX(picture) + reach * picture.scale;
      expect(countLit(picture, from)).toBe(0);
    }
  });

  test('the beam brightens on the beat, and not before', async ({ page }) => {
    test.setTimeout(LONG_TEST_MS);
    // Transcription takes longest, and the beat does not need it.
    await page.route('**/basic-pitch-model/**', (route) =>
      route.fulfill({ status: 404, body: '' }),
    );
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, CLICK_120BPM_AUDIO);
    await waitForRibbons(page);
    const readBeats = () =>
      page.evaluate(() => [...window.__mawimbi!.stringMode!.getState().beats]);
    await expect
      .poll(async () => (await readBeats()).length, { timeout: 60_000 })
      .toBeGreaterThan(0);

    const click = CLICK_120BPM_TIMES[12];
    const misses = (await readBeats()).map((beat) => Math.abs(beat - click));
    expect(Math.min(...misses)).toBeLessThan(0.02);

    // The foot of the beam, where no click sounds and lights it.
    const footAt = async (time: number) => {
      const picture = await pictureAt(page, time);
      const x = beamX(picture);
      const rows = rowProfile(picture, x - picture.scale, x + picture.scale);
      const { height, scale } = picture;
      return median(rows.slice(height - 150 * scale, height - 50 * scale));
    };
    const rest = await footAt(click + 0.45);
    expect(rest).toBeGreaterThan(0);
    expect(await footAt(click - 0.03)).toBeLessThan(1.1 * rest);
    expect(await footAt(click + 0.04)).toBeGreaterThan(1.5 * rest);
  });

  test('timbre reads apart from loudness', async ({ page }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    const trackId = await getFirstTrackId(page);

    const look = async (sharpness: number) => {
      const heard = perceptsOf(4, () => ({ midi: 60, sharpness }));
      await restoreWithPercepts(page, trackId, heard);
      const picture = await pictureAt(page, 2);
      expectNotEmpty(picture);
      return ribbonLook(picture);
    };
    // What the analysis measures on this note with three soft partials, and
    // as a sawtooth.
    const dull = await look(0.21);
    const brilliant = await look(0.54);
    test.info().annotations.push({
      type: 'measured',
      description: JSON.stringify({ dull, brilliant }),
    });
    expect(Math.abs(brilliant.width / dull.width - 1)).toBeLessThanOrEqual(
      0.05,
    );
    expect(brilliant.contrast / dull.contrast).toBeGreaterThanOrEqual(2);
  });

  test('stopped means still, and not blank', async ({ page }) => {
    await installGlCounters(page);
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(
      page,
      makeWavFixture([
        { kind: 'note', seconds: 3, midis: [60], partials: RICH },
      ]),
    );
    await waitForRibbons(page);

    const before = await pictureAt(page, 1.5);
    const counted = await readGlCounters(page);
    // The claim is about time passing, so time has to pass.
    await page.waitForTimeout(500);
    const after = await readPicture(page);

    expectNotEmpty(before);
    expect(Buffer.from(after.luminance)).toEqual(Buffer.from(before.luminance));
    expect(await readGlCounters(page)).toEqual(counted);
  });

  test('the beam strikes the ribbon where it lies', async ({ page }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(
      page,
      makeWavFixture([
        { kind: 'note', seconds: 2, midis: [67], partials: RICH },
        { kind: 'silence', seconds: 3 },
      ]),
    );
    await waitForRibbons(page);

    const sounding = await pictureAt(page, 1.5);
    expectNotEmpty(sounding);
    const { scale } = sounding;
    const beam = beamX(sounding);
    const contact = centreOf(rowProfile(sounding, beam - 1, beam + 1));
    const ribbon = centreOf(rowProfile(sounding, beam * 0.5, beam * 0.8));
    expect(Math.abs(contact - ribbon)).toBeLessThanOrEqual(3 * scale);

    // In silence the beam is one faint line, equally faint at every height.
    const silent = await pictureAt(page, 4.5);
    const atBeam = rowProfile(silent, beam - 1, beam + 1);
    const atContact = rowProfile(sounding, beam - 1, beam + 1);
    expect(Math.max(...atContact)).toBeGreaterThan(200);
    // Its brightest spot is where it crosses the resting ribbon.
    expect(Math.max(...atBeam)).toBeLessThan(Math.max(...atContact) / 3);
    expect(median(atBeam)).toBeGreaterThan(median(rowProfile(silent, 0, 20)));
  });

  test('one canvas draws everything', async ({ page }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, LONG_AUDIO);
    await waitForRibbons(page, 1);
    await expect(pictureCanvases(page)).toHaveCount(1);
  });

  test('song length does not matter', async ({ page }) => {
    test.setTimeout(LONG_TEST_MS);
    await installGlCounters(page);
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    const trackId = await getFirstTrackId(page);
    const hour = 3600;
    const heard = perceptsOf(hour, (t) => ({
      midi: 60 + (Math.floor(t) % 12),
    }));
    await restoreWithPercepts(page, trackId, heard);

    // The page boundaries of the texture lie every 25.6 s.
    for (const time of [10, 25.7, 1800, 3590]) {
      expectNotEmpty(await pictureAt(page, time));
    }
    const { textureBytes } = await readGlCounters(page);
    expect(textureBytes).toBeGreaterThan(0);
    expect(textureBytes).toBeLessThanOrEqual(5 * 1024 * 1024);
  });

  test('semitones are evenly spaced', async ({ page }) => {
    test.setTimeout(LONG_TEST_MS);
    const noteSeconds = 0.6;
    const scale = Array.from({ length: 25 }, (_, i) => 48 + i); // C3 to C5
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(
      page,
      makeWavFixture(
        scale.map((midi) => ({
          kind: 'note',
          seconds: noteSeconds,
          midis: [midi],
          partials: RICH,
        })),
      ),
    );
    await waitForRibbons(page);

    const heights: number[] = [];
    for (let i = 0; i < scale.length; i++) {
      const picture = await pictureAt(page, (i + 0.67) * noteSeconds);
      const beam = beamX(picture);
      const contact = centreOf(rowProfile(picture, beam - 1, beam + 1));
      heights.push(contact / picture.scale);
    }
    const first = heights[0];
    const step = (heights[scale.length - 1] - first) / (scale.length - 1);
    expect(step).toBeLessThan(-5); // higher notes lie higher
    heights.forEach((height, i) => {
      expect(Math.abs(height - (first + i * step))).toBeLessThanOrEqual(1);
    });
  });

  test('the picture comes back after the context is lost @webkit', async ({
    page,
  }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(
      page,
      makeWavFixture([
        { kind: 'note', seconds: 3, midis: [60], partials: RICH },
      ]),
    );
    await waitForRibbons(page);
    const before = await pictureAt(page, 1.5);
    expectNotEmpty(before);

    await page.locator('.string-mode__canvas').evaluate((element) => {
      const gl = (element as HTMLCanvasElement).getContext('webgl2')!;
      const extension = gl.getExtension('WEBGL_lose_context')!;
      return new Promise<void>((resolve) => {
        element.addEventListener('webglcontextlost', () => {
          // Asking within the event itself is too early for the browser.
          setTimeout(() => {
            element.addEventListener('webglcontextrestored', () => resolve());
            extension.restoreContext();
          });
        });
        extension.loseContext();
      });
    });
    await passFrames(page, 3);
    const after = await readPicture(page);
    expectNotEmpty(after);
    expect(Buffer.from(after.luminance)).toEqual(Buffer.from(before.luminance));
  });

  test('the stage and the toolbar take the theme that was chosen', async ({
    page,
  }) => {
    const colours = async (theme: 'dark' | 'light') => {
      await page.evaluate(
        (t) => localStorage.setItem('mawimbi-theme', t),
        theme,
      );
      await page.reload();
      await expectStringMode(page);
      const stage = await readPicture(page);
      const toolbar = await page
        .locator('.floating-toolbar')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      return { corner: stage.luminance[0], toolbar };
    };
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    const dark = await colours('dark');
    const light = await colours('light');
    expect(dark.corner).toBeLessThan(20);
    expect(light.corner).toBeGreaterThan(240);
    expect(light.toolbar).not.toBe(dark.toolbar);
  });

  test('what is drawn is what is heard @webkit', async ({ page }) => {
    await page.goto(STRING_PROJECT);
    await uploadAudioFile(
      page,
      makeWavFixture([{ kind: 'note', seconds: 20, midis: [60] }]),
    );
    await waitForRibbons(page);
    await seekAndDraw(page, 0);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeGreaterThan(1);

    // Both are read at the end of the same frame, right after it was drawn.
    const samples = await page.evaluate(
      () =>
        new Promise<{ drawn: number; heard: number; engine: number }[]>(
          (resolve) => {
            const { playback, stringMode } = window.__mawimbi!;
            const taken: { drawn: number; heard: number; engine: number }[] =
              [];
            const take = () => {
              taken.push({
                drawn: stringMode!.getState().time,
                heard: playback.getHeardTime(),
                engine: playback.getEngineTime(),
              });
              if (taken.length < 30) requestAnimationFrame(take);
              else resolve(taken);
            };
            requestAnimationFrame(take);
          },
        ),
    );
    const lookAhead = 0.05;
    for (const { drawn, heard, engine } of samples) {
      expect(Math.abs(heard - drawn)).toBeLessThanOrEqual(1 / 60);
      expect(engine - heard).toBeGreaterThanOrEqual(lookAhead - 0.005);
    }
  });
});

/** Light above the background at which the eye finds a ribbon's outline. */
const OUTLINE = 20;

/** Outer width of a ribbon, and how far its core outshines its body. */
function ribbonLook(picture: Picture) {
  const beam = beamX(picture);
  const profile = rowProfile(picture, beam * 0.55, beam * 0.8);
  const background = median(profile);
  const light = profile.map((value) => value - background);
  const centre = Math.round(centreOf(profile));
  const upper = distanceTo(OUTLINE, light.slice(0, centre + 1).reverse());
  const lower = distanceTo(OUTLINE, light.slice(centre));
  const body = light[centre + Math.round(lower * 0.8)];
  return { width: upper + lower, contrast: light[centre] / body };
}

/** Rows until the light falls to `level`, between two rows if need be. */
function distanceTo(level: number, light: number[]): number {
  const beyond = light.findIndex((value) => value < level);
  const [inside, outside] = [light[beyond - 1], light[beyond]];
  return beyond - 1 + (inside - level) / (inside - outside);
}
