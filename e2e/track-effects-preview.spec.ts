import { expect, test, uploadAudioFile, BURST_TAIL_AUDIO } from './fixtures';
import { meanLuminance } from './helpers/pixelDecode';
import {
  getFirstTrackId,
  waitForBackgroundAnalysis,
} from './helpers/mawimbiBridge';

/**
 * Live effects preview while dragging (spec 006, milestone 6, mawimbi#543):
 * while a slider in the effects drawer is being dragged — before release —
 * the visible window of the active track's spectrogram shows an honest
 * windowed post-effect render as a provisional overlay. The overlay never
 * touches `SpectrogramCache`'s persisted entry: the entry's
 * `effectsParamsHash` must keep reading dry throughout the drag, and only
 * the eventual release/commit (spec 004 M6, `track-effects.spec.ts`)
 * changes it.
 *
 * Same fixture and dry-window geometry as `track-effects.spec.ts` — proven
 * tuned against `test-burst-tail.wav`'s decaying noise burst.
 */

const DRAWER_ANIMATION_MS = 350;
const DEFAULT_PIXELS_PER_SECOND = 200;
const DRY_WINDOW_START_SEC = 0.45;
const DRY_WINDOW_END_SEC = 0.75;
const CLIP_X_START_PX = 100;
const TAIL_ENERGY_MARGIN = 0.1;
// A drag step every ~30ms comfortably straddles PREVIEW_THROTTLE_MS's
// 150ms window (effectsPreview.ts) with several ticks, without needing to
// import the constant into an e2e spec that shouldn't depend on
// implementation internals.
const DRAG_STEP_DELAY_MS = 30;
const DRAG_STEPS = 8;

async function openEffectsDrawer(page: import('@playwright/test').Page) {
  await page.getByTitle('Show effects').click();
  await page.waitForTimeout(DRAWER_ANIMATION_MS);
}

async function rewindToStart(page: import('@playwright/test').Page) {
  await page.locator('.floating-toolbar').getByTitle('Rewind').click();
}

async function dryWindowClip(page: import('@playwright/test').Page) {
  const playheadLineY = await page
    .locator('.scrubber__playhead')
    .evaluate((el) => el.getBoundingClientRect().bottom);
  const viewportWidth = page.viewportSize()?.width ?? 0;

  return {
    x: CLIP_X_START_PX,
    y: Math.round(
      playheadLineY - DRY_WINDOW_END_SEC * DEFAULT_PIXELS_PER_SECOND,
    ),
    width: viewportWidth - CLIP_X_START_PX,
    height: Math.round(
      (DRY_WINDOW_END_SEC - DRY_WINDOW_START_SEC) * DEFAULT_PIXELS_PER_SECOND,
    ),
  };
}

async function getEffectsHash(
  page: import('@playwright/test').Page,
  trackId: string,
): Promise<string | undefined> {
  return page.evaluate(
    (id) => window.__mawimbi?.spectrogramCache.getEntry(id)?.effectsParamsHash,
    trackId,
  );
}

async function hasPreviewOverlay(
  page: import('@playwright/test').Page,
  trackId: string,
): Promise<boolean> {
  const result = await page.evaluate(
    (id) => window.__mawimbi?.previewOverlay.hasOverlay(id),
    trackId,
  );
  return result ?? false;
}

/** Drags the Space slider's thumb toward its maximum without releasing.
 * Radix's slider drag calls the real `setPointerCapture` Web API on
 * `pointerdown`, which only succeeds for a pointer the browser itself
 * considers active — a `dispatchEvent('pointerdown', ...)` (CLAUDE.md's
 * usual recommendation for custom pointer gestures) doesn't create one, so
 * capture silently fails and no drag registers. `page.mouse` drives a real
 * CDP-level pointer session instead; safe here since the slider is a
 * normal static-position element, not part of the tilted/transformed
 * runway that motivated the `dispatchEvent` guidance elsewhere. Caller is
 * responsible for the eventual `page.mouse.up()`. */
async function dragSpaceSliderWithoutRelease(
  page: import('@playwright/test').Page,
) {
  const thumb = page.getByRole('slider', { name: 'Space amount' });
  // Thumb's parent is a positioning wrapper span, not the slider root —
  // Track is a sibling of that wrapper one level further up.
  const track = thumb.locator('xpath=../../span[@data-slot="slider-track"]');
  const box = await track.boundingBox();
  if (!box) throw new Error('Space slider track not found');

  const y = box.y + box.height / 2;
  const startX = box.x;
  const endX = box.x + box.width;

  await page.mouse.move(startX, y);
  await page.mouse.down();

  for (let step = 1; step <= DRAG_STEPS; step++) {
    const x = startX + ((endX - startX) * step) / DRAG_STEPS;
    await page.mouse.move(x, y);
    await page.waitForTimeout(DRAG_STEP_DELAY_MS);
  }

  return { thumb };
}

/** Drags the Space slider's thumb to its maximum and back down to its
 * starting value (0), without releasing — a round trip. Radix's own
 * `onValueCommit` only fires when the released value differs from the
 * value at drag-*start* (`@radix-ui/react-slider`'s `handleSlideEnd`), so
 * releasing after this drag never calls it at all. */
async function dragSpaceSliderRoundTrip(page: import('@playwright/test').Page) {
  const thumb = page.getByRole('slider', { name: 'Space amount' });
  const track = thumb.locator('xpath=../../span[@data-slot="slider-track"]');
  const box = await track.boundingBox();
  if (!box) throw new Error('Space slider track not found');

  const y = box.y + box.height / 2;
  const startX = box.x;
  const endX = box.x + box.width;

  await page.mouse.move(startX, y);
  await page.mouse.down();

  for (let step = 1; step <= DRAG_STEPS; step++) {
    const x = startX + ((endX - startX) * step) / DRAG_STEPS;
    await page.mouse.move(x, y);
    await page.waitForTimeout(DRAG_STEP_DELAY_MS);
  }
  for (let step = DRAG_STEPS - 1; step >= 0; step--) {
    const x = startX + ((endX - startX) * step) / DRAG_STEPS;
    await page.mouse.move(x, y);
    await page.waitForTimeout(DRAG_STEP_DELAY_MS);
  }

  return { thumb };
}

/** Drags the Space slider's thumb from its *current* position to
 * `targetFraction` (0–1 of the track's width) without releasing. Unlike
 * `dragSpaceSliderWithoutRelease`, which always starts from the track's
 * left edge (correct only when the thumb starts at 0), this starts from
 * the thumb's own bounding box — required once a prior drag has already
 * moved the thumb away from 0, since a value=100 thumb's clickable center
 * sits inset from the track's raw right edge by the thumb's own radius. */
async function dragSpaceSliderFromCurrentTo(
  page: import('@playwright/test').Page,
  targetFraction: number,
) {
  const thumb = page.getByRole('slider', { name: 'Space amount' });
  const track = thumb.locator('xpath=../../span[@data-slot="slider-track"]');
  const trackBox = await track.boundingBox();
  const thumbBox = await thumb.boundingBox();
  if (!trackBox || !thumbBox) throw new Error('Space slider not found');

  const y = trackBox.y + trackBox.height / 2;
  const startX = thumbBox.x + thumbBox.width / 2;
  const endX = trackBox.x + trackBox.width * targetFraction;

  await page.mouse.move(startX, y);
  await page.mouse.down();

  for (let step = 1; step <= DRAG_STEPS; step++) {
    const x = startX + ((endX - startX) * step) / DRAG_STEPS;
    await page.mouse.move(x, y);
    await page.waitForTimeout(DRAG_STEP_DELAY_MS);
  }

  return { thumb };
}

test.describe('Live effects preview while dragging', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/project/test-id?runway');
    await uploadAudioFile(page, BURST_TAIL_AUDIO);
    await expect(page.locator('.timeline__track')).toHaveCount(1);
    // Every preview assertion below polls for at most 15 s, and a preview
    // tick needs the same worker that melody and rhythm extraction are
    // still occupying right after an upload — so start once they're
    // actually done, rather than after a fixed wait that was only ever
    // long enough for the spectrogram (mawimbi#577: this test failed 2 of
    // 4 runs on master with the old 3 s wait).
    await waitForBackgroundAnalysis(page, await getFirstTrackId(page));
    await rewindToStart(page);
  });

  test('a live drag shows tail energy in the preview window without touching the persisted (dry) entry, then commits normally on release', async ({
    page,
  }) => {
    await openEffectsDrawer(page);
    const trackId = await getFirstTrackId(page);

    const dryLuminance = await meanLuminance(page, await dryWindowClip(page));
    const dryHash = await getEffectsHash(page, trackId);

    const { thumb } = await dragSpaceSliderWithoutRelease(page);
    await expect(thumb).toHaveAttribute('aria-valuenow', '100');

    // Still mid-drag: the preview overlay shows tail energy in what was a
    // near-black dry region, but the persisted entry's hash — and the
    // overlay-presence bridge — must both confirm nothing has committed
    // yet.
    await expect(async () => {
      const luminance = await meanLuminance(page, await dryWindowClip(page));
      expect(luminance).toBeGreaterThan(dryLuminance + TAIL_ENERGY_MARGIN);
    }).toPass({ timeout: 15_000 });

    expect(await getEffectsHash(page, trackId)).toBe(dryHash);
    expect(await hasPreviewOverlay(page, trackId)).toBe(true);

    // Release — commits the amount (spec 004 M6) and clears the preview
    // overlay (Decision 1 teardown).
    await page.mouse.up();

    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(false);

    // Existing commit behavior (track-effects.spec.ts) still holds: the
    // persisted entry's hash changes and the committed tiles show tail
    // energy on their own, independent of any preview.
    await expect
      .poll(() => getEffectsHash(page, trackId), { timeout: 15_000 })
      .not.toBe(dryHash);

    await expect(async () => {
      const luminance = await meanLuminance(page, await dryWindowClip(page));
      expect(luminance).toBeGreaterThan(dryLuminance + TAIL_ENERGY_MARGIN);
    }).toPass({ timeout: 15_000 });
  });

  // Regression for a code-review finding (mawimbi#551), confirmed against a
  // real drag before the fix: Radix's onValueCommit never fires when a drag
  // releases back at its starting value, so clearing the overlay only from
  // `commitAmount` left it stuck on screen indefinitely for this gesture.
  test('a round-trip drag back to the original amount still clears the preview overlay on release', async ({
    page,
  }) => {
    await openEffectsDrawer(page);
    const trackId = await getFirstTrackId(page);
    const dryHash = await getEffectsHash(page, trackId);

    const { thumb } = await dragSpaceSliderRoundTrip(page);
    await expect(thumb).toHaveAttribute('aria-valuenow', '0');

    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(true);

    await page.mouse.up();

    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(false);
    // The overlay clearing directly (not via a hash change) is exactly the
    // point of this test — the committed hash is genuinely unchanged.
    expect(await getEffectsHash(page, trackId)).toBe(dryHash);
  });

  // Regression: `PreviewScheduler.clear()` used to call the underlying
  // throttled function's `.cancel()` with no options. Per throttle-debounce,
  // that sets an internal `cancelled` flag that is never reset — every
  // future call to that same cached-per-track throttled wrapper silently
  // no-ops forever. `clear()` runs at the end of every drag (both the direct
  // commitAmount/endDrag call and usePreviewOverlay.ts's
  // effectsParamsHash-changed effect), so only the *first* drag on a track
  // ever produced a preview; every drag after that looked completely
  // unresponsive (confirmed against a real drag before the fix). Fixed by
  // passing `{ upcomingOnly: true }`, which drops just the pending trailing
  // tick instead of permanently disabling the wrapper.
  test('a second drag on the same track still produces a live preview after the first one commits', async ({
    page,
  }) => {
    await openEffectsDrawer(page);
    const trackId = await getFirstTrackId(page);

    const { thumb: firstThumb } = await dragSpaceSliderWithoutRelease(page);
    await expect(firstThumb).toHaveAttribute('aria-valuenow', '100');
    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(true);
    await page.mouse.up();
    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(false);

    const { thumb: secondThumb } = await dragSpaceSliderFromCurrentTo(page, 0);
    await expect(secondThumb).toHaveAttribute('aria-valuenow', '0');
    await expect
      .poll(() => hasPreviewOverlay(page, trackId), { timeout: 15_000 })
      .toBe(true);
    await page.mouse.up();
  });

  // Regression: `writePreviewOverlay` (Spectrogram.tsx) drew the (feathered)
  // preview tile over the dry tiles with ordinary `source-over` compositing,
  // using the tile's own per-pixel alpha (which encodes *loudness* —
  // `createColorMap`: alpha=0 at silence, alpha=255 at peak — not "how
  // opaque this layer is"). Since real spectrogram content is rarely at
  // max loudness, the still-present dry tile showed through underneath
  // almost everywhere instead of the preview replacing it — most visible
  // when turning an effect *down* after a loud commit: the old committed
  // tail kept bleeding through, unchanged, throughout the new (quieter)
  // drag (confirmed against a real drag before the fix — the "quiet"
  // reading stayed bit-identical to the loud committed reading). Fixed by
  // erasing the dry content first with the same feather-gradient shape
  // before compositing the overlay on top.
  test('turning Space back down previews as quiet, not blended with the old loud committed tail', async ({
    page,
  }) => {
    await openEffectsDrawer(page);

    const dryLuminance = await meanLuminance(page, await dryWindowClip(page));

    // Commit Space to max — the dry tiles now carry a real reverb tail in
    // what was a near-black dry window.
    const { thumb } = await dragSpaceSliderWithoutRelease(page);
    await page.mouse.up();
    await expect(async () => {
      const luminance = await meanLuminance(page, await dryWindowClip(page));
      expect(luminance).toBeGreaterThan(dryLuminance + TAIL_ENERGY_MARGIN);
    }).toPass({ timeout: 15_000 });
    const committedLoudLuminance = await meanLuminance(
      page,
      await dryWindowClip(page),
    );

    // Drag back down toward 0 without releasing — the preview should read
    // close to the original dry baseline, not stay pinned near the old
    // committed loud reading.
    await dragSpaceSliderFromCurrentTo(page, 0);
    await expect(thumb).toHaveAttribute('aria-valuenow', '0');
    await expect(async () => {
      const luminance = await meanLuminance(page, await dryWindowClip(page));
      expect(luminance).toBeLessThan(
        (committedLoudLuminance + dryLuminance) / 2,
      );
    }).toPass({ timeout: 15_000 });

    await page.mouse.up();
  });
});
