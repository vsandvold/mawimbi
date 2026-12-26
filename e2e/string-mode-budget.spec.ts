/**
 * Spec 010, "Performance budget", the rows that CI checks: eight tracks, two
 * of them with chords, on the screen of a phone. Frame rate and GPU time are
 * not measured. CI draws in software, so they would say nothing.
 */
import { expect, test } from './fixtures';
import type { CDPSession, Page } from '@playwright/test';
import {
  BUDGET_PROJECT,
  seedBudgetProject,
  waitForBudgetLines,
} from './helpers/budgetProject';
import { installGlCounters, readGlCounters } from './helpers/glCounters';
import {
  installFrameProbe,
  startFrameProbe,
  stopFrameProbe,
  waitForQuiet,
} from './helpers/frameProbe';
import { startScriptProfile, stopScriptProfile } from './helpers/scriptProfile';
import { passFrames, readStage } from './helpers/stringMode';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

const TEST_TIMEOUT_MS = 240_000;
const CPU_THROTTLE = 4;
const KB = 1024;
const MB = 1024 * KB;
const PLAY_MS = 10_000;
/** What one page of the texture holds. */
const PAGE_S = 25.6;
const TINY_STAGE = { width: 320, height: 90 };
const LONG_ENOUGH = { audioSeconds: 80, analysedSeconds: 80 };

test.describe('String mode: performance budget', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await installGlCounters(page);
    await installFrameProbe(page);
  });

  test('a frame costs little script, on a CPU four times slower', async ({
    page,
  }) => {
    await openProject(page, LONG_ENOUGH);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
    await play(page, PAGE_S - 5);
    await startFrameProbe(page);
    await page.waitForTimeout(2 * PLAY_MS);
    const { frames } = await stopFrameProbe(page);

    const cost = frames.map(({ scriptMs }) => scriptMs).sort((a, b) => a - b);
    const at = (share: number) => cost[Math.floor(cost.length * share)];
    report(`script per frame: median ${at(0.5)} ms, p95 ${at(0.95)} ms`);
    expect(cost.length).toBeGreaterThan(20);
    expect(at(0.5)).toBeLessThanOrEqual(2);
    expect(at(0.95)).toBeLessThanOrEqual(4);
  });

  test('playing draws once per frame, uploads little, and leaves React alone', async ({
    page,
  }) => {
    const runwayRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/(RunwayTimeline|Scrubber)\.tsx/.test(request.url())) {
        runwayRequests.push(request.url());
      }
    });
    await openProject(page, LONG_ENOUGH);
    await play(page, 5);
    await startFrameProbe(page);
    await page.waitForTimeout(PLAY_MS);
    const view = await stopFrameProbe(page);

    // The next page is fetched during the 5 s before it is needed, one line
    // per frame. Software is only fast enough for that on a tiny stage, and
    // what a frame sends does not depend on the size of the stage.
    expect((await readStage(page)).time).toBeLessThan(PAGE_S - 5);
    await page.setViewportSize(TINY_STAGE);
    await startFrameProbe(page);
    await expect
      .poll(async () => (await readStage(page)).time, { timeout: 30_000 })
      .toBeGreaterThan(PAGE_S + 1);
    const { frames } = await stopFrameProbe(page);

    const draws = Math.max(
      ...[...view.frames, ...frames].map((frame) => frame.draws),
    );
    const uploads = frames.filter((frame) => frame.uploadedBytes > 0).length;
    const uploaded = Math.max(...frames.map((frame) => frame.uploadedBytes));
    report(`draw calls per frame: ${draws}`);
    report(`largest upload: ${(uploaded / KB).toFixed(1)} KB`);
    report(
      `10 s of playing: ${view.commits} React commits, ` +
        `${view.tileDraws} tile draws`,
    );
    expect(view.frames.length).toBeGreaterThan(20);
    expect(draws).toBe(1);
    expect(uploads).toBeGreaterThan(40); // most lines have a next page
    expect(uploaded).toBeLessThanOrEqual(64 * KB);
    expect(view.commits).toBe(0);
    expect(view.tileDraws).toBe(0);
    expect(runwayRequests).toEqual([]);
    await expect(page.locator('.scrubber__playhead')).toHaveCount(0);
  });

  test('paused, nothing is drawn or uploaded', async ({ page }) => {
    await openProject(page, LONG_ENOUGH);
    await play(page, 1);
    await page.getByTitle('Pause').click();
    await passFrames(page, 5);
    const before = await readGlCounters(page);
    await page.waitForTimeout(2000);
    const after = await readGlCounters(page);
    report(
      `paused for 2 s: ${after.draws - before.draws} draws, ` +
        `${after.uploads - before.uploads} uploads`,
    );
    expect(after).toEqual(before);
    expect(before.draws).toBeGreaterThan(0);
  });

  test('a minute of playing leaves no memory behind', async ({ page }) => {
    await openProject(page, LONG_ENOUGH);
    const cdp = await page.context().newCDPSession(page);
    await play(page, 1);
    // What the first seconds allocate once is not growth.
    await expect
      .poll(async () => (await readStage(page)).time, { timeout: 30_000 })
      .toBeGreaterThan(8);
    const before = await heapAfterGc(cdp);
    await page.waitForTimeout(60_000);
    const growth = (await heapAfterGc(cdp)) - before;
    await expect(page.getByTitle('Pause')).toBeVisible();
    report(`heap growth in 60 s: ${(growth / MB).toFixed(2)} MB`);
    expect(growth).toBeLessThanOrEqual(1 * MB);
  });

  test('preparing a ten-minute song never blocks the page for long', async ({
    page,
  }) => {
    const load = { audioSeconds: 10, analysedSeconds: 600 };
    await seedBudgetProject(page, load);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
    await startScriptProfile(cdp);
    await page.goto(BUDGET_PROJECT);
    await waitForBudgetLines(page, load);
    await waitForQuiet(page);
    // Restoring the analysis, building the lines, uploading them.
    const { longestMs, totalMs } = await stopScriptProfile(
      cdp,
      /\/src\/features\/(stringmode|spectrogram)\//,
    );

    report(
      `longest data preparation: ${longestMs.toFixed(1)} ms ` +
        `(${totalMs.toFixed(0)} ms in all)`,
    );
    expect(totalMs).toBeGreaterThan(20);
    expect(longestMs).toBeLessThanOrEqual(50);
  });

  test('the texture does not grow with the song', async ({ page }) => {
    const bytes: number[] = [];
    let lines = 0;
    for (const minutes of [3, 60]) {
      await openProject(page, {
        audioSeconds: 10,
        analysedSeconds: minutes * 60,
      });
      bytes.push((await readGlCounters(page)).textureBytes);
      lines = (await readStage(page)).layers.length;
    }
    const per32 = (bytes[1] / lines) * 32;
    report(
      `texture for ${lines} lines: ${(bytes[0] / MB).toFixed(2)} MB at 3 min, ` +
        `${(bytes[1] / MB).toFixed(2)} MB at 60 min, ` +
        `${(per32 / MB).toFixed(2)} MB for 32 lines`,
    );
    expect(bytes[0]).toBeGreaterThan(0);
    expect(bytes[1]).toBe(bytes[0]);
    expect(per32).toBeLessThanOrEqual(5 * MB);
  });
});

type Load = Parameters<typeof seedBudgetProject>[1];

async function openProject(page: Page, load: Load): Promise<void> {
  await seedBudgetProject(page, load);
  await page.goto(BUDGET_PROJECT);
  await waitForBudgetLines(page, load);
  await waitForQuiet(page);
}

async function play(page: Page, from: number): Promise<void> {
  await page.evaluate((t) => window.__mawimbi!.playback.seekTo(t), from);
  await page.getByTitle('Play').click();
  await expect
    .poll(async () => (await readStage(page)).time, { timeout: 30_000 })
    .toBeGreaterThan(from + 1);
}

async function heapAfterGc(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage');
  return (await cdp.send('Runtime.getHeapUsage')).usedSize;
}

/** Goes into the report, for the table in the pull request. */
function report(description: string): void {
  test.info().annotations.push({ type: 'budget', description });
}
