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
import {
  installGlCounters,
  readGlCounters,
  skipDrawing,
} from './helpers/glCounters';
import {
  countProbedFrames,
  installFrameProbe,
  startFrameProbe,
  stopFrameProbe,
  waitForQuiet,
} from './helpers/frameProbe';
import { startScriptProfile, stopScriptProfile } from './helpers/scriptProfile';
import {
  DEFAULT_ZOOM,
  passFrames,
  readStage,
  setZoom,
} from './helpers/stringMode';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

const TEST_TIMEOUT_MS = 240_000;
const CPU_THROTTLE = 4;
const KB = 1024;
const MB = 1024 * KB;
const PLAY_MS = 10_000;
/** What one page of the texture holds. */
const PAGE_S = 25.6;
/** The zoom that is there when a project opens, and one that shows it all. */
const ZOOMS = [
  { name: 'close up', pixelsPerSecond: DEFAULT_ZOOM },
  { name: 'zoomed out', pixelsPerSecond: 4 },
];
const LONG_ENOUGH = { audioSeconds: 80, analysedSeconds: 80, fades: 100 };

test.describe('String mode: performance budget', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await installGlCounters(page);
    await installFrameProbe(page);
  });

  for (const { name, pixelsPerSecond } of ZOOMS) {
    test(`a frame costs little script, on a CPU four times slower (${name})`, async ({
      page,
    }) => {
      await openProject(page, LONG_ENOUGH);
      await setZoom(page, pixelsPerSecond);
      // Drawn for real there are some 30 frames, and one hiccup of the machine
      // decides the 95th percentile.
      await skipDrawing(page);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
      await play(page, PAGE_S - 5);
      await startFrameProbe(page);
      await expect
        .poll(() => countProbedFrames(page), { timeout: 60_000 })
        .toBeGreaterThan(200);
      await expect
        .poll(async () => (await readStage(page)).time, { timeout: 60_000 })
        .toBeGreaterThan(PAGE_S + 1);
      const { frames } = await stopFrameProbe(page);

      const cost = frames.map(({ scriptMs }) => scriptMs).sort((a, b) => a - b);
      const at = (share: number) => cost[Math.floor(cost.length * share)];
      report(`script per frame: median ${at(0.5)} ms, p95 ${at(0.95)} ms`);
      expect(at(0.5)).toBeLessThanOrEqual(2);
      expect(at(0.95)).toBeLessThanOrEqual(4);
    });

    test(`playing draws once per frame, uploads little, and leaves React alone (${name})`, async ({
      page,
    }) => {
      await openProject(page, LONG_ENOUGH);
      await setZoom(page, pixelsPerSecond);
      await skipDrawing(page);
      await play(page, PAGE_S - 7);
      await startFrameProbe(page);
      await page.waitForTimeout(PLAY_MS);
      const { frames, commits } = await stopFrameProbe(page);
      // Every line has turned a page, fetched one line per frame ahead of time.
      expect((await readStage(page)).time).toBeGreaterThan(PAGE_S);

      const draws = frames.map((frame) => frame.draws);
      const uploads = frames.filter((frame) => frame.uploadedBytes > 0).length;
      const uploaded = Math.max(...frames.map((frame) => frame.uploadedBytes));
      report(`draw calls per frame: ${Math.max(...draws)}`);
      report(`largest upload: ${(uploaded / KB).toFixed(1)} KB`);
      report(
        `10 s of playing, ${frames.length} frames: ${commits} React commits`,
      );
      expect(frames.length).toBeGreaterThan(100);
      expect(Math.max(...draws)).toBe(1);
      expect(uploads).toBeGreaterThan(40); // most lines have a next page
      expect(uploaded).toBeLessThanOrEqual(64 * KB);
      expect(commits).toBe(0);
    });
  }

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
      /\/src\/features\/(stringmode|arrange)\//,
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
