import {
  dismissFullscreenOverlay,
  expect,
  test,
  swipeTimeline,
  uploadAudioFile,
  CLICK_120BPM_AUDIO,
  LONG_AUDIO,
} from './fixtures';
import type { Page } from '@playwright/test';
import {
  expectReachableNow,
  goToMix,
  openTrackEffects,
  select,
  step,
} from './helpers/editSheet';
import { dragEffect, readEffect } from './helpers/effectSlider';
import { expectTracks, readStage } from './helpers/stringMode';

const DRAWER_ANIMATION_MS = 350;

async function openEffectsDrawer(page: Page) {
  await openTrackEffects(page);
  await page.waitForTimeout(DRAWER_ANIMATION_MS);
}

/**
 * Every control has to be in view at the *smallest* height of the drawer too
 * (a landscape phone). `.bottom-sheet` is `overflow: hidden`, so what does not
 * fit is silently cut: adding Crush once hid the Tone row, with every other
 * check green (`/code-review` on PR #578). jsdom has no layout, so it is
 * measured here.
 */
const SMALL_SNAP_VIEWPORT = { width: 800, height: 400 };
const PHONE_VIEWPORT = { width: 360, height: 640 };

for (const viewport of [SMALL_SNAP_VIEWPORT, PHONE_VIEWPORT]) {
  test(`everything is in view and big enough at ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await openEffectsDrawer(page);

    await expectReachableNow(page);
  });
}

/**
 * Tempo-synced Echo (spec 007 milestone 4, #560) — the drawer half of
 * Goal 5: with a confident tempo the Echo row gains subdivision choices,
 * and tapping one commits.
 *
 * Runs at both sizes, because the choices share a row with something else at
 * each: with the path on a short screen, with the switch to Edit otherwise.
 *
 * The audible half — that a synced delay reaches the rendered audio — is
 * asserted at unit level instead (`EffectsChain.test.ts`, offline/live
 * agreement on the shared param source).
 */
const BADGE_TIMEOUT_MS = 60_000;
const DOTTED_EIGHTH_TITLE = 'Echo in dotted eighth notes';

for (const viewport of [SMALL_SNAP_VIEWPORT, PHONE_VIEWPORT])
  test.describe(`Tempo-synced Echo at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test('a confident tempo adds a subdivision control that commits, and the drawer still fits the smallest snap', async ({
      page,
    }) => {
      test.setTimeout(BADGE_TIMEOUT_MS + 30_000);

      // Melody extraction contributes nothing here and is the expensive job
      // on the shared analysis worker, delaying the rhythm result this
      // test waits for by tens of seconds on a 17s fixture (same reason and
      // mechanism as `track-tempo.spec.ts`).
      await page.route('**/basic-pitch-model/**', (route) =>
        route.fulfill({ status: 404, body: '' }),
      );

      await page.goto('/project/test-id');
      await uploadAudioFile(page, CLICK_120BPM_AUDIO);
      await expectTracks(page);
      await openEffectsDrawer(page);

      // The badge is the visible proof the estimate has landed; the
      // subdivision control is gated on the same call, so waiting for one is
      // waiting for both.
      await expect(page.getByTitle('Estimated tempo')).toBeVisible({
        timeout: BADGE_TIMEOUT_MS,
      });
      const subdivisions = page.getByRole('group', { name: 'Echo sync' });
      await expect(subdivisions).toBeVisible();
      await expect(subdivisions.getByRole('button')).toHaveCount(4);

      await expectReachableNow(page);

      // Dragging Echo must not touch the sync state. It once did, when both were
      // in one `<label>` (`/code-review` on PR #582).
      const quarter = page.getByTitle('Echo in quarter notes');
      await dragEffect(page, 'Echo', 40);
      await expect(quarter).toHaveAttribute('aria-pressed', 'false');

      await page.getByTitle(DOTTED_EIGHTH_TITLE).click();
      await expect(page.getByTitle(DOTTED_EIGHTH_TITLE)).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Tapping the selected subdivision again turns sync off — the control
      // is its own on/off switch, with no separate toggle to disagree with.
      await page.getByTitle(DOTTED_EIGHTH_TITLE).click();
      await expect(page.getByTitle(DOTTED_EIGHTH_TITLE)).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });
  });

/** Effects on the whole mix (spec 014, goal 11). */
test.describe('The whole mix', () => {
  test.use({ viewport: PHONE_VIEWPORT, hasTouch: true });

  test('a swipe goes to it, and its sliders are saved apart from the track', async ({
    page,
  }) => {
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await openEffectsDrawer(page);

    await swipeTimeline(page, -100);
    await expect(step(page, 'Mix')).toHaveAttribute('aria-pressed', 'true');
    await expectReachableNow(page);
    expect(await readEffect(page, 'Echo')).toBe(0);
    await dragEffect(page, 'Echo', 50);
    const echo = await readEffect(page, 'Echo');

    await page.getByTitle('Track above').click();
    expect(await readEffect(page, 'Echo')).toBe(0);
    await goToMix(page);
    expect(await readEffect(page, 'Echo')).toBe(echo);

    const history = page.locator('.part-drawer__history');
    await history.getByTitle('Undo').click();
    await expect.poll(() => readEffect(page, 'Echo')).toBe(0);
    await history.getByTitle('Redo').click();
    await expect.poll(() => readEffect(page, 'Echo')).toBe(echo);

    await page.reload();
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await page.getByTitle('Show effects').click();
    await goToMix(page);
    await select(page, 'Mix');
    expect(await readEffect(page, 'Echo')).toBe(echo);
  });
});

test('from Edit to Effects and back, the picture does not move', async ({
  page,
}) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  await page.goto('/project/test-id');
  await uploadAudioFile(page, LONG_AUDIO);
  await expectTracks(page);
  await dismissFullscreenOverlay(page);
  await openEffectsDrawer(page);
  const measure = async () => ({
    drawer: await page.locator('.bottom-sheet').boundingBox(),
    zoom: (await readStage(page)).params.travel,
    time: (await readStage(page)).time,
  });
  const before = await measure();
  const tabs = page.getByRole('group', { name: 'Drawer' });

  await tabs.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
  expect(await measure()).toEqual(before);
  await tabs.getByRole('button', { name: 'Effects' }).click();
  await expect(page.locator('.effects-drawer')).toBeVisible();
  expect(await measure()).toEqual(before);
});
