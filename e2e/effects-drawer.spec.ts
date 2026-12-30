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
  expectKind,
  expectReachableNow,
  goToMix,
  openEffects,
  openTrackEffects,
  select,
} from './helpers/editSheet';
import { getTrack } from './helpers/drawerSlider';
import { dragEffect, effectSlider, readEffect } from './helpers/effectSlider';
import {
  expectTracks,
  expectTrackInFocus,
  readStage,
  stepTrack,
} from './helpers/stringMode';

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

/** CI draws without a graphics card, and takes twice as long as here. */
test.describe.configure({ timeout: 60_000 });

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
 * Goal 5: with a confident tempo the Echo row gains a button for how far apart
 * the echoes are.
 *
 * Runs at both sizes, because the rows are arranged differently at each.
 *
 * The audible half — that a synced delay reaches the rendered audio — is
 * asserted at unit level instead (`EffectsChain.test.ts`, offline/live
 * agreement on the shared param source).
 */
const BADGE_TIMEOUT_MS = 60_000;

for (const viewport of [SMALL_SNAP_VIEWPORT, PHONE_VIEWPORT])
  test.describe(`Tempo-synced Echo at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test('a confident tempo adds a button for the delay, and the drawer still fits the smallest snap', async ({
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
      const delay = page.getByRole('button', { name: /^Echo delay/ });
      await expect(delay).toHaveText('0.25 s');

      await expectReachableNow(page);

      // Dragging Echo must not touch the sync state. It once did, when both were
      // in one `<label>` (`/code-review` on PR #582).
      await dragEffect(page, 'Echo', 40);
      await expect(delay).toHaveText('0.25 s');

      // One button goes through all of them, and back to the fixed delay. The
      // slider beside it stays as long as it is.
      const { width } = (await getTrack(
        effectSlider(page, 'Echo'),
      ).boundingBox())!;
      for (const text of ['♩', '♪.', '♪', '♪³', '0.25 s']) {
        await delay.click();
        await expect(delay).toHaveText(text);
        const box = (await getTrack(effectSlider(page, 'Echo')).boundingBox())!;
        expect(box.width).toBeCloseTo(width, 1);
      }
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
    await expectKind(page, 'Mix');
    await expectReachableNow(page);
    expect(await readEffect(page, 'Echo')).toBe(0);
    await dragEffect(page, 'Echo', 50);
    const echo = await readEffect(page, 'Echo');

    await stepTrack(page, 'down');
    expect(await readEffect(page, 'Echo')).toBe(0);
    await goToMix(page);
    expect(await readEffect(page, 'Echo')).toBe(echo);

    const history = page.locator('.bottom-sheet__history');
    await history.getByTitle('Undo').click();
    await expect.poll(() => readEffect(page, 'Echo')).toBe(0);
    await history.getByTitle('Redo').click();
    await expect.poll(() => readEffect(page, 'Echo')).toBe(echo);

    await page.reload();
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    // A project opens with it.
    await page.getByTitle('Show effects').click();
    await expectTrackInFocus(page, 'mix');
    await select(page, 'Mix');
    expect(await readEffect(page, 'Echo')).toBe(echo);
  });
});

test('Edit and Effects are panels of their own, and the picture does not move', async ({
  page,
}) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  await page.goto('/project/test-id');
  await uploadAudioFile(page, LONG_AUDIO);
  await expectTracks(page);
  await dismissFullscreenOverlay(page);
  await openEffectsDrawer(page);
  const measure = async () => ({
    zoom: (await readStage(page)).params.travel,
    time: (await readStage(page)).time,
  });
  const before = await measure();
  const panel = page.locator('.bottom-sheet');
  const title = panel.getByRole('heading');
  await expect(title).toHaveText('Effects');
  await expect(panel.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  await panel.getByTitle('Close').click();
  await expect(panel).toHaveCount(0);
  expect(await measure()).toEqual(before);
  await page.getByTitle('Edit notes').click();
  await expect(title).toHaveText('Edit');
  await expect(panel.getByRole('button', { name: 'Effects' })).toHaveCount(0);
  expect(await measure()).toEqual(before);
});

test('with a mouse, buttons zoom and so select, also beside a panel', async ({
  page,
}) => {
  await page.goto('/project/test-id');
  await uploadAudioFile(page, LONG_AUDIO);
  await expectTracks(page);
  await dismissFullscreenOverlay(page);
  await openEffects(page);
  await page.waitForTimeout(DRAWER_ANIMATION_MS);
  const before = (await readStage(page)).params.travel;
  await page.getByTitle('Zoom in').click();
  await expect
    .poll(async () => (await readStage(page)).params.travel)
    .not.toBe(before);
  await page.getByTitle('Zoom out').click();
});
