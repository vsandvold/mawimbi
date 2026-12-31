/**
 * How long the app's own code keeps the page busy when a song that was edited
 * a lot is edited again: eight tracks of four minutes, each with 1200 notes and
 * cut into 1000 clips. Each and the mix have 100 fades as well. PR #733 fixed
 * panels that took seconds on such a song, which no test with a few clips could
 * show (kb/decisions.md, 2026-12-30).
 *
 * Only the app's own functions for editing are counted. React's development
 * build and the drawing would say little about the live site.
 */
import type { CDPSession, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  BUDGET_PROJECT,
  seedBudgetProject,
  waitForBudgetLines,
} from './helpers/budgetProject';
import { readScale } from './helpers/drawerSlider';
import { chooseMode, select, slider, status } from './helpers/editSheet';
import { waitForQuiet, installFrameProbe } from './helpers/frameProbe';
import { installGlCounters, skipDrawing } from './helpers/glCounters';
import { startScriptProfile, stopScriptProfile } from './helpers/scriptProfile';
import { stepTrack } from './helpers/stringMode';

test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 20_000 });

const TEST_TIMEOUT_MS = 180_000;
const CPU_THROTTLE = 6;
const SONG = {
  audioSeconds: 240,
  analysedSeconds: 240,
  edited: { notes: 1200, clips: 1000 },
  fades: 100,
};
/** What works out an edit and shows it in a panel. */
const EDITING =
  /\/src\/features\/(arrange|notes|selection|tracks|project|workstation)\//;
/** What an action sets off can begin a few frames after it. */
const SETTLE_MS = 1000;

/**
 * In milliseconds, two to three times what was measured on 2026-12-30, because
 * CI is not equally fast every time. Before each clip stopped being compared
 * with each note, a step of Time took 5000. The goal is 50 for a step and 200
 * for a tap, so lower these when something gets faster, and never raise them.
 */
const LIMITS = {
  'open Effects': 1200,
  'open Edit': 600,
  'Volume, one step': 3500,
  'Move, one step': 3000,
  'Clone, one step': 3000,
  'Fade out, one step': 3000,
  'let go': 500,
  'change tracks': 800,
};

test('editing a song that was edited a lot stays within its budget', async ({
  page,
}) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  await installGlCounters(page);
  await installFrameProbe(page);
  await seedBudgetProject(page, SONG);
  await page.goto(BUDGET_PROJECT);
  await waitForBudgetLines(page, SONG);
  await waitForQuiet(page);
  await skipDrawing(page);
  const cdp = await page.context().newCDPSession(page);
  const check = (name: keyof typeof LIMITS, act: () => Promise<unknown>) =>
    checkBudget(page, cdp, name, act);

  await check('open Effects', () => page.getByTitle('Effects').click());
  await page.locator('.bottom-sheet').getByTitle('Close').click();
  await expect(page.locator('.bottom-sheet')).toHaveCount(0);
  await check('open Edit', () => page.getByTitle('Edit').click());

  await select(page, 'Section');
  for (const name of ['Volume', 'Move', 'Clone', 'Fade out'] as const) {
    await chooseMode(page, name);
    const found = slider(page, name);
    await found.focus();
    // A copy is selected as soon as it is made, and its slider is at zero.
    const read = async () => [
      (await readScale(found)).value,
      await status(page).innerText(),
    ];
    const before = await read();
    // Held, so that it is a drag until the key is let go.
    await check(`${name}, one step`, () => page.keyboard.down('ArrowRight'));
    expect(await read()).not.toEqual(before);
    await check('let go', () => page.keyboard.up('ArrowRight'));
    // An edit is played, unless that is over already.
    await page.evaluate(() => window.__mawimbi!.playback.pause());
  }

  await check('change tracks', () => stepTrack(page, 'down'));
});

async function checkBudget(
  page: Page,
  cdp: CDPSession,
  name: keyof typeof LIMITS,
  act: () => Promise<unknown>,
): Promise<void> {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
  await startScriptProfile(cdp);
  await act();
  await page.waitForTimeout(SETTLE_MS);
  const { totalMs } = await stopScriptProfile(cdp, EDITING);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const description = `${name}: ${totalMs.toFixed(0)} ms`;
  test.info().annotations.push({ type: 'budget', description });
  expect.soft(totalMs, name).toBeLessThanOrEqual(LIMITS[name]);
}
