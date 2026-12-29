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
import { expectTracks } from './helpers/stringMode';

const DRAWER_ANIMATION_MS = 350;

async function openEffectsDrawer(page: Page) {
  await page.getByTitle('Show effects').click();
  await page.waitForTimeout(DRAWER_ANIMATION_MS);
}

function measureFit(page: Page) {
  return page.evaluate(() => {
    const content = document.querySelector('.bottom-sheet__content')!;
    const inner = document.querySelector('.effects-bottom-sheet')!;
    return {
      available: content.clientHeight,
      needed: inner.scrollHeight,
      lastRowBottom: document
        .querySelector('.effects-bottom-sheet')!
        .lastElementChild!.getBoundingClientRect().bottom,
      contentBottom: content.getBoundingClientRect().bottom,
    };
  });
}

/**
 * Every row has to be reachable at the *smallest* height of the drawer
 * (`EffectsBottomSheet.tsx`'s `SMALL_SNAP_POINT_PX`, used when the viewport is
 * shorter than 425px — a landscape phone). `.bottom-sheet` is
 * `overflow: hidden` with its content area sized to the snap height, so a
 * row that doesn't fit is silently clipped rather than scrolled into reach:
 * adding Crush pushed the content to 182px of 160px, hiding the Tone row
 * entirely, with every other check green (`/code-review` on PR #578).
 *
 * jsdom can't see this — it has no real layout (kb/verification.md) — so
 * the invariant lives here, as a measurement rather than a CSS comment.
 */
const SMALL_SNAP_VIEWPORT = { width: 800, height: 400 };
const PHONE_VIEWPORT = { width: 360, height: 640 };

for (const viewport of [SMALL_SNAP_VIEWPORT, PHONE_VIEWPORT]) {
  test(`all five rows are inside the drawer at ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await openEffectsDrawer(page);

    const fit = await measureFit(page);
    expect(fit.needed).toBeLessThanOrEqual(fit.available);
    // The scrollHeight comparison alone would pass if the rows were
    // positioned out of the visible area some other way, so assert the last
    // row's painted bottom edge is inside the sheet too.
    expect(fit.lastRowBottom).toBeLessThanOrEqual(fit.contentBottom);
  });
}

/**
 * Tempo-synced Echo (spec 007 milestone 4, #560) — the drawer half of
 * Goal 5: with a confident tempo the Echo row gains subdivision choices,
 * and tapping one commits.
 *
 * Runs at the small-snap viewport on purpose. The subdivision control is the
 * first thing added to the drawer since Crush took its content to 182px of
 * the 160px snap (`/code-review` on PR #578), so "does the drawer still fit"
 * is asserted in the same breath as "the control is there" — it shares the
 * Echo row rather than taking a row of its own precisely because of that
 * budget, and this is the only level that can see it (jsdom has no layout).
 *
 * The audible half — that a synced delay reaches the rendered audio — is
 * asserted at unit level instead (`EffectsChain.test.ts`, offline/live
 * agreement on the shared param source).
 */
const BADGE_TIMEOUT_MS = 60_000;
const DOTTED_EIGHTH_TITLE = 'Echo in dotted eighth notes';

test.describe('Tempo-synced Echo', () => {
  test.use({ viewport: SMALL_SNAP_VIEWPORT });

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

    const fit = await measureFit(page);
    expect(fit.needed).toBeLessThanOrEqual(fit.available);
    expect(fit.lastRowBottom).toBeLessThanOrEqual(fit.contentBottom);

    // Dragging the Echo fader must not touch the sync state. It did: the row
    // was a `<label>`, a `<button>` is labelable, so the label's control
    // resolved to the first subdivision button and Radix's non-interactive
    // `<span role="slider">` forwarded every click to it — silently toggling
    // sync, adding an undo entry and kicking off an offline re-render on each
    // drag (`/code-review` on PR #582). jsdom does not model label click
    // forwarding, so this half of the regression lives here.
    const quarter = page.getByTitle('Echo in quarter notes');
    const echoSlider = page.getByRole('slider', { name: 'Echo amount' });
    await echoSlider.click();
    await expect(echoSlider).toHaveAttribute('aria-valuenow', /\d+/);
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

  const echoSlider = (page: Page) =>
    page.getByRole('slider', { name: 'Echo amount' });

  /** Touches it in the middle, which sets it to about half. */
  async function setEchoToHalf(page: Page) {
    const track = page
      .locator('.effects-bottom-sheet__effect', { has: echoSlider(page) })
      .locator('[data-slot="slider"]');
    await track.click();
  }

  const readEcho = async (page: Page) =>
    Number(await echoSlider(page).getAttribute('aria-valuenow'));

  test('a swipe goes to it, and its sliders are saved apart from the track', async ({
    page,
  }) => {
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await openEffectsDrawer(page);

    await swipeTimeline(page, -100);
    await expect(page.getByText('The whole mix')).toBeVisible();
    const fit = await measureFit(page);
    expect(fit.needed).toBeLessThanOrEqual(fit.available);
    expect(await readEcho(page)).toBe(0);
    await setEchoToHalf(page);
    expect(Math.abs((await readEcho(page)) - 50)).toBeLessThan(5);

    await page.getByTitle('Next track').click();
    expect(await readEcho(page)).toBe(0);
    await page.getByTitle('The whole mix').click();
    expect(Math.abs((await readEcho(page)) - 50)).toBeLessThan(5);

    // Behind the drawer, only the keyboard reaches it.
    const undo = page.getByTitle('Undo');
    await undo.evaluate((el) => (el as HTMLElement).click());
    await expect.poll(() => readEcho(page)).toBe(0);
    const redo = page.getByTitle('Redo');
    await redo.evaluate((el) => (el as HTMLElement).click());
    await expect.poll(() => readEcho(page)).toBeGreaterThan(45);

    await page.reload();
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await openEffectsDrawer(page);
    await page.getByTitle('The whole mix').click();
    expect(Math.abs((await readEcho(page)) - 50)).toBeLessThan(5);
  });
});
