/**
 * Spec 010, decision 13: every parameter of String mode can be tuned live, in
 * the app's own tuning overlay.
 */
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
  uploadAudioFile,
} from './fixtures';
import type { Page } from '@playwright/test';
import {
  FLOW_KNOB_GROUPS,
  FLOW_KNOBS,
} from '../src/features/stringmode/flowKnobs';
import {
  type FlowParamKey,
  STRING_MODE,
} from '../src/features/stringmode/flowParams';
import { BAND } from './helpers/bandFixture';
import { installGlCounters, readGlCounters } from './helpers/glCounters';
import { waitForMelodyResult } from './helpers/mawimbiBridge';
import {
  passFrames,
  type Picture,
  readPicture,
  readStage,
  seekAndDraw,
  STRING_PROJECT,
  waitForRibbons,
} from './helpers/stringMode';

const KEYS = FLOW_KNOB_GROUPS.flatMap(({ keys }) => keys);
const PHONE = { width: 390, height: 844 };
const LONG_TEST_MS = 180_000;
/** For the worker to hand over what it built from the last notes. */
const SETTLE_FRAMES = 30;
/** A hit of the drums, 50 ms in, while voice, chords and bass sound. */
const BUSY_MOMENT = 1.55;

const overlay = (page: Page) => page.locator('.tuning-overlay');
const slider = (page: Page, key: FlowParamKey) =>
  overlay(page).getByRole('slider', { name: FLOW_KNOBS[key].label });

async function openTuning(page: Page): Promise<void> {
  await page.getByLabel('More').click();
  await page.getByRole('menuitem', { name: 'Show Tuning' }).click();
  await expect(overlay(page)).toBeVisible();
}

async function closeTuning(page: Page): Promise<void> {
  await page.getByTitle('Close tuning overlay').click();
  await expect(overlay(page)).toHaveCount(0);
}

async function unfoldAll(page: Page): Promise<void> {
  for (const group of await overlay(page).locator('details').all()) {
    if ((await group.getAttribute('open')) !== null) continue;
    await group.locator('summary').click();
  }
}

/** To the end that is further away from the setting. */
async function moveFar(page: Page, key: FlowParamKey): Promise<number> {
  const { min, max } = FLOW_KNOBS[key];
  const isLow = STRING_MODE[key] - min < max - STRING_MODE[key];
  await slider(page, key).press(isLow ? 'End' : 'Home');
  return isLow ? max : min;
}

function differs(a: Picture, b: Picture): boolean {
  return a.luminance.some((light, i) => light !== b.luminance[i]);
}

test.describe('String mode: tuning', () => {
  test('every slider reaches the paused picture, and Close restores it', async ({
    page,
  }) => {
    test.setTimeout(LONG_TEST_MS);
    await page.setViewportSize(PHONE);
    await page.goto(STRING_PROJECT);
    const parts = [BAND.voice, BAND.keys, BAND.drums];
    for (const [i, part] of parts.entries()) {
      await uploadAudioFile(page, makeWavFixture(part));
      await waitForRibbons(page, i + 1);
    }
    await dismissFullscreenOverlay(page);
    await seekAndDraw(page, BUSY_MOMENT);
    // The notes change the lines once more when they arrive.
    const trackIds = await page
      .locator('.string-mode__track')
      .evaluateAll((tracks) => tracks.map((el) => el.dataset.trackId!));
    for (const trackId of trackIds) {
      await waitForMelodyResult(page, trackId);
    }
    await passFrames(page, SETTLE_FRAMES);
    const before = await readPicture(page);
    expect((await readStage(page)).params).toEqual(STRING_MODE);

    await openTuning(page);
    await unfoldAll(page);
    await expect(overlay(page).getByRole('slider')).toHaveCount(KEYS.length);
    expect(KEYS.length).toBe(Object.keys(STRING_MODE).length);
    await closeTuning(page);

    const unseen: FlowParamKey[] = [];
    for (const key of KEYS) {
      await openTuning(page);
      await unfoldAll(page);
      const value = await moveFar(page, key);
      await passFrames(page, 1);
      expect((await readStage(page)).params, key).toEqual({
        ...STRING_MODE,
        [key]: value,
      });
      const isSeen = async () => differs(before, await readPicture(page));
      if (key === 'echoTime') {
        // The echoes are built again in the worker once the slider rests.
        await expect.poll(isSeen).toBe(true);
      } else if (!(await isSeen())) {
        unseen.push(key);
      }
      await closeTuning(page);
      await expect.poll(isSeen, { message: `${key} restored` }).toBe(false);
      expect((await readStage(page)).params).toEqual(STRING_MODE);
    }
    expect(unseen).toEqual([]);
  });

  test('it changes the picture while playing, too', async ({ page }) => {
    await openWithVoice(page);
    await openTuning(page);
    await page.getByTitle('Play').click();
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeGreaterThan(0.2);
    await slider(page, 'travel').press('End');
    await expect
      .poll(async () => (await readStage(page)).params.travel)
      .toBe(FLOW_KNOBS.travel.max);
    await expect(page.getByTitle('Pause')).toBeVisible();
  });

  test('it leaves the picture in sight, and folds away without forgetting', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openWithVoice(page);
    await openTuning(page);
    await unfoldAll(page);

    const box = (await overlay(page).boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(PHONE.height / 2);
    // The beam stays in sight along its whole length.
    expect(box.x + box.width).toBeLessThan(PHONE.width * STRING_MODE.now);

    await slider(page, 'glow').press('End');
    await page.getByTitle('Minimise tuning overlay').click();
    await expect(overlay(page).getByRole('slider')).toHaveCount(0);
    expect((await overlay(page).boundingBox())!.height).toBeLessThan(80);
    expect((await readStage(page)).params.glow).toBe(FLOW_KNOBS.glow.max);

    await page.getByTitle('Restore tuning overlay').click();
    await unfoldAll(page);
    await expect(slider(page, 'glow')).toHaveAttribute(
      'aria-valuenow',
      `${FLOW_KNOBS.glow.max}`,
    );
  });

  test('Copy hands over the settings', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openWithVoice(page);
    await openTuning(page);
    await slider(page, 'travel').press('End');
    await page.getByRole('button', { name: 'Copy' }).click();
    const readClipboard = () =>
      page.evaluate(() => navigator.clipboard.readText());
    await expect.poll(readClipboard).toContain('STRING_MODE');
    const copied = await readClipboard();
    expect(copied).toContain(`travel: ${FLOW_KNOBS.travel.max},`);
    expect(copied).toContain(`chroma: ${STRING_MODE.chroma},`);
  });

  test('an open panel at rest costs no frames', async ({ page }) => {
    await installGlCounters(page);
    await openWithVoice(page);
    await openTuning(page);
    await unfoldAll(page);
    await slider(page, 'glow').press('End');
    await passFrames(page, 5);
    const { draws } = await readGlCounters(page);
    await passFrames(page, 30);
    expect((await readGlCounters(page)).draws).toBe(draws);
  });
});

async function openWithVoice(page: Page): Promise<void> {
  await page.goto(STRING_PROJECT);
  await uploadAudioFile(page, makeWavFixture(BAND.voice));
  await waitForRibbons(page);
  await dismissFullscreenOverlay(page);
}
