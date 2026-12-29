import {
  expect,
  test,
  uploadAudioFile,
  EARLY_BURST_AUDIO_14S,
} from './fixtures';
import { openTrackEffects } from './helpers/editSheet';
import { getTrack } from './helpers/drawerSlider';
import { effectSlider } from './helpers/effectSlider';
import type { Page } from '@playwright/test';
import { waitForRibbons } from './helpers/stringMode';
import { getEffectsHash, getFirstTrackId } from './helpers/mawimbiBridge';

/**
 * Regression for mawimbi#554: `Tone.Offline()` (used by
 * `renderTrackOffline`/`renderTrackOfflineWindow` — the effects-refresh and
 * live-preview pipelines) implements itself by mutating the
 * process-global "current context" (`Tone.setContext()`) for the duration
 * of its callback, then restoring whatever context was current *when that
 * call started* — not a real save/restore stack
 * (`node_modules/tone/Tone/core/context/Offline.ts`). The live-effects-
 * preview scheduler (`effectsPreview.ts`) fires a new offline render every
 * ~150ms while a slider is dragged, and each render takes 1-5+ seconds to
 * resolve — so overlapping `Tone.Offline()` calls are the norm for any
 * drag longer than about a second, not a rare edge case. When a
 * later-started call's render finishes *after* an earlier one's, its
 * restore overwrites the correct live context with the earlier call's
 * already-rendered, defunct `OfflineContext` — permanently stranding the
 * process-global context for the rest of the session. Everything that
 * reads `Tone.getContext()`/`Tone.getDestination()`/`Tone.getTransport()`
 * afterward (not just this feature) then operates against a dead context.
 *
 * Confirmed against the real (unmocked) Tone.js build: this exact test
 * fails — `debugGetGlobalContextName()` reports `'OfflineContext'` instead
 * of the live app's `'Context'` — against the pre-fix `renderTrackOffline`
 * (`Tone.Offline()`'s global-context-swap pattern); it passes against the
 * fix (`new Tone.OfflineContext(...)` built manually, with every node's
 * `context` passed explicitly, never touching the global at all).
 *
 * The uploaded fixture has a single, sharply-localized noise burst near
 * the *start* of an otherwise-silent 14s track (deliberately asymmetric,
 * not mirrored front/back) — a reversed time axis would move the
 * committed analysis' loudest moment from early to late,
 * unmistakable, unlike a symmetric two-burst fixture.
 */

const DRAG_STEP_DELAY_MS = 500;
const DRAG_WAYPOINTS = [0.3, 0.7, 0.2, 0.9, 0.5, 1.0, 0.6, 0.85];
/** The burst sounds within the first seconds of fourteen. */
const EARLY_S = 4;

function loudestMoment(page: Page, trackId: string): Promise<number> {
  return page.evaluate((id) => {
    const { loudness, hop } = window.__mawimbi!.trackAnalysis.getPercepts(id)!;
    return loudness.indexOf(Math.max(...loudness)) * hop;
  }, trackId);
}

test.describe('Effects offline render context isolation', () => {
  test('a slow multi-second effects drag during playback never strands the global Tone context, and the committed analysis runs forward in time', async ({
    page,
  }) => {
    // Transcription and String mode both compute on the GPU, which is one
    // thread of software here. The transcription would take the pace out of
    // the drag that this test is about, and nothing here looks at notes.
    await page.route('**/basic-pitch-model/**', (route) => route.abort());
    await page.goto('/project/test-id');
    await uploadAudioFile(page, EARLY_BURST_AUDIO_14S);
    await waitForRibbons(page);

    const trackId = await getFirstTrackId(page);
    const dryHash = await getEffectsHash(page, trackId);

    await expect
      .poll(() =>
        page.evaluate(() =>
          Boolean(window.__mawimbi?.debugGetGlobalContextName),
        ),
      )
      .toBe(true);
    const liveContextName = await page.evaluate(() =>
      window.__mawimbi!.debugGetGlobalContextName(),
    );
    expect(liveContextName).not.toBe('OfflineContext');

    expect(await loudestMoment(page, trackId)).toBeLessThan(EARLY_S);

    await openTrackEffects(page);
    await page.waitForTimeout(350);
    await page.locator('.floating-toolbar').getByTitle('Rewind').click();
    await page.getByTitle('Play').click();

    const box = await getTrack(effectSlider(page, 'Space')).boundingBox();
    if (!box) throw new Error('Space slider not found');
    const y = box.y + box.height / 2;

    // Slow, continuous, human-like drag over several real seconds — long
    // enough that many preview ticks (one per ~150ms) overlap with each
    // other's 1-5s render+analyse duration, reproducing the overlapping
    // Tone.Offline() calls this test guards against. Wanders back and
    // forth rather than moving monotonically, closer to a real drag.
    await page.mouse.move(box.x, y);
    await page.mouse.down();
    for (const frac of DRAG_WAYPOINTS) {
      await page.mouse.move(box.x + box.width * frac, y, { steps: 5 });
      await page.waitForTimeout(DRAG_STEP_DELAY_MS);
    }
    await page.mouse.up();

    await expect
      .poll(() => getEffectsHash(page, trackId), { timeout: 20_000 })
      .not.toBe(dryHash);
    await page.waitForTimeout(1000);

    const finalContextName = await page.evaluate(() =>
      window.__mawimbi!.debugGetGlobalContextName(),
    );
    expect(finalContextName).toBe(liveContextName);
    expect(finalContextName).not.toBe('OfflineContext');

    expect(await loudestMoment(page, trackId)).toBeLessThan(EARLY_S);
  });
});
