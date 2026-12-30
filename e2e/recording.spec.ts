import type { Page } from '@playwright/test';
import { expect, test, uploadAudioFile, SHORT_AUDIO } from './fixtures';
import { expectTracks, readStage, waitForRibbons } from './helpers/stringMode';
import { installFakeMicStream } from './helpers/fakeMicStream';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import {
  installAudioContextSpy,
  ensureAudioContextRunning,
  recordAudio,
} from './helpers/recording';

// Chrome's --use-fake-device-for-media-stream provides a synthetic audio signal
// (beeping tone) from a virtual microphone. Combined with
// --use-fake-ui-for-media-stream, this auto-grants microphone permission
// without a user gesture, enabling headless recording tests.
// --autoplay-policy=no-user-gesture-required lets Tone.js AudioContext resume
// without requiring an explicit user gesture in the e2e environment.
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

test.describe('Recording', () => {
  test.beforeEach(async ({ page }) => {
    await installAudioContextSpy(page);
    await page.goto('/project/test-id');
    await ensureAudioContextRunning(page);
  });

  test('drawer opens from the mic button and closes via its own close control', async ({
    page,
  }) => {
    await page.getByTitle('Recording').click();

    const drawer = page.getByText('Recording', { exact: true });
    await expect(drawer).toBeVisible();

    await page.getByTitle('Close').click();

    await expect(drawer).not.toBeVisible();
  });

  test('other sheet toggles are inert while counting in and recording', async ({
    page,
  }) => {
    // A backing track first, so Lyrics/Mixer/Effects are only disabled by
    // the recording lock below — otherwise they'd already be disabled by
    // the empty-project guard and the assertions would prove nothing.
    await uploadAudioFile(page, SHORT_AUDIO);
    await expectTracks(page);

    await page.getByTitle('Recording').click();
    await page.getByTitle('Record', { exact: true }).click();

    // Counting in: every other sheet toggle is disabled, including the
    // recording drawer's own toggle and close control (drawer stays open
    // through count-in and recording — spec 005 Decision 5).
    await expect(page.locator('.count-in')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTitle('Recording')).toBeDisabled();
    await expect(page.getByTitle('Lyrics')).toBeDisabled();
    await expect(page.getByTitle('Close')).toBeDisabled();

    await expect(page.locator('.count-in')).not.toBeVisible({
      timeout: 5000,
    });

    // Still locked once active recording starts.
    await expect(page.getByTitle('Recording')).toBeDisabled();
    await expect(page.getByTitle('Lyrics')).toBeDisabled();
    await expect(page.getByTitle('Close')).toBeDisabled();

    await page.getByTitle('Stop').click();
    await expectTracks(page, 2, {
      timeout: 5000,
    });

    // Idle again: toggles and the drawer's own close control are reachable.
    await expect(page.getByTitle('Recording')).toBeEnabled();
    await expect(page.getByTitle('Lyrics')).toBeEnabled();
    await expect(page.getByTitle('Close')).toBeEnabled();
  });

  test('monitoring: toggle + slider present, enabling warns, cancelling recording keeps monitoring inert without erroring', async ({
    page,
  }) => {
    await page.getByTitle('Recording').click();

    const monitorToggle = page.getByTitle('Hear yourself');
    await expect(monitorToggle).toBeVisible();
    await expect(
      page.getByRole('slider', { name: 'Monitor volume' }),
    ).toBeVisible();

    await monitorToggle.click();

    await expect(
      page.getByText('You hear yourself now. Use headphones against feedback.'),
    ).toBeVisible();
    await expect(page.getByTitle('Hear yourself')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Toggle + slider stay present through count-in/recording too (the
    // drawer's own controls, per spec 005 Decision 3/5).
    await page.getByTitle('Record', { exact: true }).click();
    await expect(page.locator('.count-in')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTitle('Hear yourself')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(
      page.getByRole('slider', { name: 'Monitor volume' }),
    ).toBeVisible();
    await page.getByTitle('Cancel').click();
  });

  test('monitoring defaults to off each session (no persistence)', async ({
    page,
  }) => {
    await page.getByTitle('Recording').click();
    await page.getByTitle('Hear yourself').click();
    await expect(page.getByTitle('Hear yourself')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.reload();
    await ensureAudioContextRunning(page);

    await page.getByTitle('Recording').click();
    await expect(page.getByTitle('Hear yourself')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  test('recording creates a track with a ribbon, rewinds, and plays back', async ({
    page,
  }) => {
    await recordAudio(page);

    await waitForRibbons(page);
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeCloseTo(0, 6);

    // Recorded track can be played back
    const playButton = page.getByTitle('Play');
    await expect(playButton).toBeEnabled({ timeout: 5000 });
    await playButton.click();
    await expect(page.getByTitle('Pause')).toBeVisible();
  });
});

test.describe('Recording with existing tracks', () => {
  test('overdub recording adds track and both can play back', async ({
    page,
  }) => {
    await installAudioContextSpy(page);
    await page.goto('/project/test-id');
    await ensureAudioContextRunning(page);

    // Upload a backing track first
    await uploadAudioFile(page, SHORT_AUDIO);
    await expectTracks(page);

    await recordAudio(page, {
      durationMs: 1500,
      expectedTrackCount: 2,
    });

    await page.getByTitle('Play').click();
    await expect(page.getByTitle('Pause')).toBeVisible();
  });
});

test.describe('A recording after a reload', () => {
  const VOICE_HZ = 440;
  const AUDIBLE = 0.01;

  test('still has its sound', async ({ page }) => {
    await installFakeMicStream(page, VOICE_HZ);
    await listenToOutput(page);
    await installAudioContextSpy(page);
    await page.goto('/project/test-id');
    await ensureAudioContextRunning(page);
    await recordAudio(page, { durationMs: 1500 });
    await expect(page.getByText('Recording stopped')).toBeVisible();

    await page.reload();
    await ensureAudioContextRunning(page);
    await waitForRibbons(page);
    await page.getByTitle('Play').click();

    await expect
      .poll(() => getOutputLevel(page, VOICE_HZ), { timeout: 10_000 })
      .toBeGreaterThan(AUDIBLE);
  });
});

test.describe('Microphone level meter', () => {
  const VOICE_HZ = 440;
  /** The voice is a sine at full level, which is 3 dB below the top. */
  const LOUD = 0.8;

  test('shows the level while recording, and is empty afterwards', async ({
    page,
  }) => {
    await installFakeMicStream(page, VOICE_HZ);
    await installAudioContextSpy(page);
    await page.goto('/project/test-id');
    await ensureAudioContextRunning(page);
    await page.getByTitle('Recording').click();
    expect(await readMeter(page)).toBe(0);

    await page.getByTitle('Record', { exact: true }).click();
    await expect.poll(() => readMeter(page)).toBeGreaterThan(LOUD);
    await expect(page.getByText('Recording…')).toBeVisible();
    await expect.poll(() => readMeter(page)).toBeGreaterThan(LOUD);

    await page.getByTitle('Stop').click();
    await expectTracks(page);
    expect(await readMeter(page)).toBe(0);
  });

  /** The share of the meter that is filled, as drawn. */
  function readMeter(page: Page): Promise<number> {
    return page
      .locator('.mic-level-meter__bar')
      .evaluate(
        (bar) =>
          bar.getBoundingClientRect().width /
          bar.parentElement!.getBoundingClientRect().width,
      );
  }
});
