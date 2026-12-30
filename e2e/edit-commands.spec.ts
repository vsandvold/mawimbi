import { expect, makeWavFixture, test, uploadAudioFile } from './fixtures';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/**
 * Edits and undo, heard and seen (spec 011, goals 1 to 3). What the commands
 * accept and how the history works is covered by unit tests.
 */

const TONE_SECONDS = 30;
const TONE_MIDI = 69;
const TONE_HZ = 440;
// Loudness normalization starts a file this quiet well below full volume.
const QUIET_LEVEL = 0.02;
const FADER_DRAG_PX = 60;
const DRAG_STEPS = 8;
// The measuring window is a fifth of a second long.
const LEVEL_TIMEOUT_MS = 10_000;

async function uploadQuietTone(page: Page) {
  await uploadAudioFile(
    page,
    makeWavFixture([
      {
        kind: 'note',
        seconds: TONE_SECONDS,
        midis: [TONE_MIDI],
        level: QUIET_LEVEL,
      },
    ]),
  );
}

async function openMixer(page: Page) {
  await page.getByTitle('Mixer').click();
  await expect(page.locator('.channel').first()).toBeVisible();
  // The sheet slides in; the fader has to stand still to be dragged.
  await page
    .locator('.bottom-sheet-popup')
    .evaluate((sheet) =>
      Promise.all(sheet.getAnimations().map((a) => a.finished)),
    );
}

function fader(page: Page) {
  return page.locator('.channel [data-slot="slider-thumb"]').first();
}

async function getFaderValue(page: Page) {
  return Number(await fader(page).getAttribute('aria-valuenow'));
}

async function dragFader(page: Page) {
  const box = (await fader(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + FADER_DRAG_PX, y, { steps: DRAG_STEPS });
  await page.mouse.up();
}

async function expectLevelNear(page: Page, level: number) {
  await expect
    .poll(async () => (await getOutputLevel(page, TONE_HZ)) / level, {
      timeout: LEVEL_TIMEOUT_MS,
    })
    .toBeCloseTo(1, 1);
}

async function playAndMeasure(page: Page) {
  await page.getByTitle('Play').click();
  let level = 0;
  await expect
    .poll(
      async () => {
        const previous = level;
        level = await getOutputLevel(page, TONE_HZ);
        return level > 0 ? previous / level : 0;
      },
      { timeout: LEVEL_TIMEOUT_MS },
    )
    .toBeCloseTo(1, 2);
  return level;
}

test('undoing the first fader move brings back the starting level', async ({
  page,
}) => {
  await listenToOutput(page);
  await page.goto('/project/test-id');
  await uploadQuietTone(page);
  await expectTracks(page, 1);
  const startLevel = await playAndMeasure(page);
  await openMixer(page);
  const startValue = await getFaderValue(page);

  await dragFader(page);
  expect(await getFaderValue(page)).toBeGreaterThan(startValue);
  await expect
    .poll(() => getOutputLevel(page, TONE_HZ))
    .toBeGreaterThan(startLevel * 1.2);

  await page.getByTitle('Close').click();
  await page.getByTitle('Undo').click();

  await expectLevelNear(page, startLevel);
  await openMixer(page);
  expect(await getFaderValue(page)).toBe(startValue);
});

test('undoing and redoing an upload keeps its colour and instrument', async ({
  page,
}) => {
  await page.goto('/project/test-id');
  await uploadQuietTone(page);
  await expectTracks(page, 1);
  await openMixer(page);
  const channel = page.locator('.channel');
  await channel.locator('.channel__instrument').click();
  await page.getByRole('menuitem', { name: 'Drums' }).click();
  await expect(channel.getByTitle('Drums')).toBeVisible();
  const colour = await channel.evaluate((el) => el.style.backgroundColor);
  await page.getByTitle('Close').click();

  // The instrument first, then the upload.
  await page.getByTitle('Undo').click();
  await page.getByTitle('Undo').click();
  await expect(page.locator('.string-mode__track')).toHaveCount(0);
  await page.getByTitle('Redo').click();
  await expectTracks(page, 1);
  await page.getByTitle('Redo').click();

  await openMixer(page);
  await expect(channel.getByTitle('Drums')).toBeVisible();
  expect(await channel.evaluate((el) => el.style.backgroundColor)).toBe(colour);
});

test('several edits at once are heard at once, and one undo takes them back', async ({
  page,
}) => {
  await listenToOutput(page);
  await page.goto('/project/test-id');
  await uploadQuietTone(page);
  await expectTracks(page, 1);
  const startLevel = await playAndMeasure(page);
  const before = await page.evaluate(() =>
    window.__mawimbi!.project!.getState(),
  );

  const results = await page.evaluate(() => {
    const { edit, getState } = window.__mawimbi!.project!;
    const { trackId } = getState().tracks[0];
    return [
      edit([
        ['SET_TRACK_VOLUME', { trackId, volume: 90 }],
        ['SET_TRACK_EFFECT', { trackId, effectId: 'tone', amount: 500 }],
      ]),
      edit([
        ['SET_TRACK_VOLUME', { trackId, volume: 10 }],
        ['SET_TRACK_EFFECT', { trackId, effectId: 'tone', amount: 40 }],
      ]),
    ];
  });
  expect(results[0]).toMatchObject({ ok: false, commandIndex: 1 });
  expect(results[1]).toEqual({ ok: true, changed: true });
  await expect
    .poll(() => getOutputLevel(page, TONE_HZ))
    .toBeLessThan(startLevel * 0.7);

  await page.getByTitle('Undo').click();

  await expectLevelNear(page, startLevel);
  expect(
    await page.evaluate(() => window.__mawimbi!.project!.getState()),
  ).toEqual(before);
});
