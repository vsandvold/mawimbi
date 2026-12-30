import { expect, makeWavFixture, test, uploadAudioFile } from './fixtures';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/**
 * The audio engine outlives the project page. The tracks of a project that
 * was left kept playing along with the next one. Only links inside the app
 * show this: a page load starts a new engine.
 */

const TONE_SECONDS = 20;
const FIRST_HZ = 440;
const SECOND_HZ = 1000;
// Tones play at about 0.1 or more; what is absent measures below 0.0001.
const AUDIBLE = 0.02;
const SILENT = 0.001;
const AUTO_SAVE_WAIT_MS = 500;

async function uploadTone(page: Page, frequencyHz: number) {
  await uploadAudioFile(
    page,
    makeWavFixture([{ kind: 'tone', seconds: TONE_SECONDS, frequencyHz }]),
  );
  await expectTracks(page, 1);
  await page.waitForTimeout(AUTO_SAVE_WAIT_MS);
}

async function playAndExpectTone(page: Page, frequencyHz: number) {
  await page.getByTitle('Play').click();
  await expect
    .poll(() => getOutputLevel(page, frequencyHz), { timeout: 10_000 })
    .toBeGreaterThan(AUDIBLE);
}

async function goHome(page: Page) {
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Mawimbi' })).toBeVisible();
}

async function expectSilence(page: Page, frequencyHz: number) {
  await expect
    .poll(() => getOutputLevel(page, frequencyHz))
    .toBeLessThan(SILENT);
}

test('a project plays its own tracks only', async ({ page }) => {
  await listenToOutput(page);
  await page.goto('/project/first');
  await uploadTone(page, FIRST_HZ);
  await playAndExpectTone(page, FIRST_HZ);
  await page.waitForTimeout(AUTO_SAVE_WAIT_MS);
  const levelAlone = await getOutputLevel(page, FIRST_HZ);

  // Leaving while it plays stops it.
  await goHome(page);
  await expectSilence(page, FIRST_HZ);

  await page.getByTitle('New project').click();
  await uploadTone(page, SECOND_HZ);
  await playAndExpectTone(page, SECOND_HZ);
  expect(await getOutputLevel(page, FIRST_HZ)).toBeLessThan(SILENT);

  // And the other way round. The first project is the older one.
  await goHome(page);
  await page.getByTitle('Open project', { exact: true }).last().click();
  await expectTracks(page, 1);
  await playAndExpectTone(page, FIRST_HZ);
  await page.waitForTimeout(AUTO_SAVE_WAIT_MS);
  expect(await getOutputLevel(page, SECOND_HZ)).toBeLessThan(SILENT);
  // Once, not on top of the copy from before.
  const levelReopened = await getOutputLevel(page, FIRST_HZ);
  expect(levelReopened / levelAlone).toBeGreaterThan(0.9);
  expect(levelReopened / levelAlone).toBeLessThan(1.1);
});
