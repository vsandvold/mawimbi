/**
 * Spec 010, milestone 7, and decision 10's row on recording: a take is drawn
 * while it is recorded, and the timeline is locked as it always was.
 */
import {
  expect,
  LONG_AUDIO_10S,
  swipeTimelineHorizontal,
  test,
  touchTap,
  uploadAudioFile,
} from './fixtures';
import type { Page } from '@playwright/test';
import { CHANNELS } from '../src/features/stringmode/flowLine';
import { installFakeMicStream } from './helpers/fakeMicStream';
import { installLiveMagnitudes, sing } from './helpers/liveMagnitudes';
import {
  ensureAudioContextRunning,
  installAudioContextSpy,
} from './helpers/recording';
import {
  beamX,
  centreOf,
  expectNotEmpty,
  readPicture,
  readStage,
  readTracks,
  passFrames,
  rowProfile,
  scrubTo,
  STRING_PROJECT,
  waitForRibbons,
} from './helpers/stringMode';

const LOW_MIDI = 48;
const HIGH_MIDI = 67;
const LIVE_FRAMES = 160;
/** A track whose analysis has not arrived yet. */
const RESTING_FRAMES = 2;
const TAP_MS = 60;
/** Brighter than the beam in silence, which means the take is running. */
const SOUNDING = 150;
/** Two seconds, and drawing in software takes its share of the machine. */
const COUNT_IN_TIMEOUT_MS = 10_000;
const READBACK_TIMEOUT_MS = 15_000;
const TEST_TIMEOUT_MS = 60_000;

test.use({
  hasTouch: true,
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
  permissions: ['microphone'],
});

test.describe('String mode: recording', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await installAudioContextSpy(page);
    await installLiveMagnitudes(page);
    await openProject(page);
  });

  test('the ribbon follows the voice, and the analysis replaces it', async ({
    page,
  }) => {
    await sing(page, LOW_MIDI);
    await startRecording(page);
    const low = await steadyContact(page);
    await sing(page, HIGH_MIDI);
    await expect
      .poll(async () => low - (await contactHeight(page)))
      .toBeGreaterThan(50);
    const high = await steadyContact(page);

    // The same axis as every other ribbon: semitones are evenly spaced.
    await sing(page, (LOW_MIDI + HIGH_MIDI + 1) / 2);
    await expect
      .poll(async () => {
        const middle = await contactHeight(page);
        return (low - middle) / (low - high);
      })
      .toBeCloseTo(10 / 19, 1);

    await page.getByTitle('Stop').click();
    await expect(page.locator('.string-mode__track')).toHaveCount(1);
    await expect
      .poll(async () =>
        (await readStage(page)).layers.every(
          ({ frames }) => frames > RESTING_FRAMES && frames !== LIVE_FRAMES,
        ),
      )
      .toBe(true);

    // The recording rewinds when it ends, and can be played back.
    expect(
      await page.locator('.scrubber__phantom').evaluate((el) => el.scrollLeft),
    ).toBe(0);
    await page.getByTitle('Play').click();
    await expect(page.getByTitle('Pause')).toBeVisible();
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeGreaterThan(0.2);
  });

  test('a sound from the microphone reaches the ribbon', async ({
    page,
    context,
  }) => {
    // Nothing is stubbed after the microphone: worklet, queue, pitch, picture.
    const real = await context.newPage();
    await installAudioContextSpy(real);
    await installFakeMicStream(real, 440);
    await openProject(real);
    await page.close();

    await startRecording(real);
    await expect.poll(() => newestPitch(real)).toBeCloseTo(69, 0);
    await real.getByTitle('Stop').click();
    await expect(real.locator('.string-mode__track')).toHaveCount(1);
  });

  test('silence draws a wire, and time does not freeze', async ({ page }) => {
    await sing(page, null);
    await startRecording(page);
    const { time } = await readStage(page);
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeGreaterThan(time + 0.5);
    const [live] = await readTracks(page);
    expect(live.frames).toBe(LIVE_FRAMES);
    await page.getByTitle('Stop').click();
  });

  test('an overdub starts at the beam, and locks the timeline', async ({
    page,
  }) => {
    await uploadAudioFile(page, LONG_AUDIO_10S);
    await waitForRibbons(page, 1);
    const from = 1;
    await scrubTo(page, from);

    await sing(page, HIGH_MIDI);
    await page.getByTitle('Show recording').click();
    await page.getByTitle('Record', { exact: true }).click();

    // The lead-in plays, the picture waits.
    await expect(page.locator('.count-in')).toBeVisible();
    const { time: whileCounting } = await readStage(page);
    expect(whileCounting).toBeCloseTo(from, 2);
    await expectZoomLocked(page);
    await expect(page.locator('.count-in')).not.toBeVisible({
      timeout: COUNT_IN_TIMEOUT_MS,
    });

    // On a busy machine the count-in ends late, and the take with it.
    const startedBy = await engineTime(page);

    // Then both tracks run through the beam, and nothing moves them.
    await expect.poll(async () => (await readTracks(page)).length).toBe(2);
    await expectZoomLocked(page);
    await swipeTimelineHorizontal(page, -160);
    expect(await engineTime(page)).toBeGreaterThan(from);
    await expect
      .poll(() => contactLight(page), { timeout: READBACK_TIMEOUT_MS })
      .toBeGreaterThan(SOUNDING);

    await touchTap(page, TAP_MS); // stops the take
    await expect(page.locator('.string-mode__track')).toHaveCount(2);
    // The live line may still be up when the track of the take arrives.
    await expect
      .poll(async () =>
        (await readStage(page)).layers.some(
          ({ frames }) => frames === LIVE_FRAMES,
        ),
      )
      .toBe(false);
    await passFrames(page, 5);
    expect(await readTracks(page)).toHaveLength(2);
    // Where it is, is known with its lines.
    await waitForRibbons(page, 2);
    const [, take] = await readTracks(page);
    expect(take.startTime).toBeGreaterThan(from - 0.3);
    expect(take.startTime).toBeLessThanOrEqual(startedBy);
    await expect(page.getByTitle('Zoom in')).toBeEnabled();
  });
});

async function openProject(page: Page): Promise<void> {
  await page.goto(STRING_PROJECT);
  await page.getByText('Dismiss').click();
  await ensureAudioContextRunning(page);
}

/** MIDI number at the end of the live line. Resting is 60. */
function newestPitch(page: Page): Promise<number> {
  return page.evaluate((channels) => {
    const { layers } = window.__mawimbi!.stringMode!.getState();
    const { data } = layers.at(-1)!.line;
    return data[data.length - channels];
  }, CHANNELS);
}

async function startRecording(page: Page): Promise<void> {
  await page.getByTitle('Show recording').click();
  await page.getByTitle('Record', { exact: true }).click();
  await expect(page.locator('.count-in')).toBeVisible();
  await expect(page.locator('.count-in')).not.toBeVisible({
    timeout: COUNT_IN_TIMEOUT_MS,
  });
  await expect
    .poll(async () => (await readTracks(page)).length)
    .toBeGreaterThan(0);
}

const engineTime = (page: Page) =>
  page.evaluate(() => window.__mawimbi!.playback.getEngineTime());

async function expectZoomLocked(page: Page): Promise<void> {
  await expect(page.getByTitle('Zoom in')).toBeDisabled();
  await expect(page.getByTitle('Zoom out')).toBeDisabled();
}

async function contactProfile(page: Page): Promise<number[]> {
  const picture = await readPicture(page);
  const beam = beamX(picture);
  return rowProfile(picture, beam - 1, beam + 1);
}

const contactHeight = async (page: Page) =>
  centreOf(await contactProfile(page));
const contactLight = async (page: Page) =>
  Math.max(...(await contactProfile(page)));

/** Where the contact is once it has stopped moving, on a ribbon beside it. */
async function steadyContact(page: Page): Promise<number> {
  let height = Number.NaN;
  await expect(async () => {
    const picture = await readPicture(page);
    expectNotEmpty(picture);
    const beam = beamX(picture);
    height = centreOf(rowProfile(picture, beam - 1, beam + 1));
    const ribbon = centreOf(rowProfile(picture, beam * 0.6, beam * 0.9));
    expect(Math.abs(height - ribbon)).toBeLessThanOrEqual(3 * picture.scale);
  }).toPass();
  return height;
}
