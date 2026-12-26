import { expect, test } from './fixtures';
import {
  ensureAudioContextRunning,
  installAudioContextSpy,
} from './helpers/recording';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/**
 * A take is only saved when the recording is stopped, so leaving in the middle
 * of one asks first. What is discarded must also end: the audio engine and the
 * microphone outlive the project page.
 */

test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
  permissions: ['microphone'],
});

type MicWindow = Window & { __micTracks: MediaStreamTrack[] };

const COUNT_IN_TIMEOUT_MS = 5000;
const TAKE_MS = 500;

async function openProject(page: Page) {
  await installAudioContextSpy(page);
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as MicWindow).__micTracks = tracks;
    const { mediaDevices } = navigator;
    const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'New project' }).click();
  await ensureAudioContextRunning(page);
}

async function startCountIn(page: Page) {
  await page.getByTitle('Show recording').click();
  await page.getByTitle('Record', { exact: true }).click();
  await expect(page.locator('.count-in')).toBeVisible({
    timeout: COUNT_IN_TIMEOUT_MS,
  });
}

async function startTake(page: Page) {
  await startCountIn(page);
  await expect(page.locator('.count-in')).not.toBeVisible({
    timeout: COUNT_IN_TIMEOUT_MS,
  });
  await page.waitForTimeout(TAKE_MS);
}

const warning = (page: Page) => page.getByRole('alertdialog');
const goBack = (page: Page) => page.getByRole('link', { name: 'Back' }).click();
const discard = (page: Page) =>
  page.getByRole('button', { name: 'Discard and leave' }).click();

function countLiveMicrophones(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as MicWindow).__micTracks.filter(
        (track) => track.readyState === 'live',
      ).length,
  );
}

test.describe('Leaving a project while recording', () => {
  test.beforeEach(({ page }) => openProject(page));

  test('staying keeps the take going, and stopping it saves it', async ({
    page,
  }) => {
    await startTake(page);

    await goBack(page);
    await expect(warning(page)).toBeVisible();
    await page.getByRole('button', { name: 'Keep recording' }).click();
    await expect(warning(page)).not.toBeVisible();
    await page.getByTitle('Stop').click();
    await expectTracks(page, 1);

    // Nothing is at risk any more, so nothing is asked.
    await goBack(page);
    await expect(page.getByText('1 track')).toBeVisible();
  });

  test('leaving ends the take and lets go of the microphone', async ({
    page,
  }) => {
    await startTake(page);
    expect(await countLiveMicrophones(page)).toBe(1);

    await page.goBack();
    await expect(warning(page)).toBeVisible();
    await discard(page);

    await expect(page.getByRole('heading', { name: 'Mawimbi' })).toBeVisible();
    await expect(page.getByText('0 tracks')).toBeVisible();
    await expect.poll(() => countLiveMicrophones(page)).toBe(0);

    // The next project starts clean, and can record.
    await page.getByRole('button', { name: 'New project' }).click();
    await startTake(page);
    await page.getByTitle('Stop').click();
    await expectTracks(page, 1);
  });

  test('the count-in counts as recording', async ({ page }) => {
    await startCountIn(page);

    await goBack(page);
    await discard(page);

    await expect(page.getByRole('heading', { name: 'Mawimbi' })).toBeVisible();
    await expect.poll(() => countLiveMicrophones(page)).toBe(0);
  });

  test('the warning shows in full screen', async ({ page }) => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByText('Enter Full Screen').click();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(true);
    await startTake(page);

    await goBack(page);

    // Only what is inside the full screen element is shown.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Boolean(
            document.fullscreenElement?.querySelector('[role=alertdialog]'),
          ),
        ),
      )
      .toBe(true);
  });

  test('closing or reloading the page asks too', async ({ page }) => {
    await startTake(page);

    const asked = page.waitForEvent('dialog');
    const reload = page.reload().catch(() => {});
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.accept();
    await reload;
  });
});
