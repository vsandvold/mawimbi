/**
 * Spec 010, decision 12: String mode is the timeline's view. The runway is
 * left as the fallback without WebGL2, and behind `?runway`.
 */
import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO_10S,
  makeWavFixture,
  SHORT_AUDIO,
  test,
  uploadAudioFile,
} from './fixtures';
import type { Page } from '@playwright/test';
import { BAND } from './helpers/bandFixture';
import { getEngineTime } from './helpers/mawimbiBridge';
import {
  expectNotEmpty,
  expectStringMode,
  pictureAt,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = '/project/test-id';
const RUNWAY_CODE = /\/(RunwayTimeline|Scrubber|Timeline)\.tsx/;
const STRING_CODE = /\/StringTimeline\.tsx/;
/** Anything that would offer the other view by name. */
const VIEW_NAMES = /runway|string mode|classic|timeline view|switch view/i;

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

async function expectRunway(page: Page): Promise<void> {
  await expect(page.locator('.scrubber__playhead')).toBeVisible();
  await expect(page.locator('.timeline__track')).toHaveCount(1);
  await expect(page.locator('.string-mode')).toHaveCount(0);
}

test.describe('String mode is the view', () => {
  test('a project opens in it, and the runway is not even loaded', async ({
    page,
  }) => {
    const urls = recordRequests(page);
    await page.goto(PROJECT);
    await uploadAudioFile(page, makeWavFixture(BAND.voice));
    await waitForRibbons(page);
    expectNotEmpty(await pictureAt(page, 1));

    await expect(page.locator('.scrubber__playhead')).toHaveCount(0);
    await expect(page.locator('.timeline')).toHaveCount(0);
    expect(urls.filter((url) => RUNWAY_CODE.test(url))).toEqual([]);
  });

  test('a stored project opens in it from the home page', async ({ page }) => {
    await page.goto(PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    // The project is saved after a delay; the list is where that shows.
    await expect(async () => {
      await page.goto('/');
      await expect(page.getByText('1 track')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByText('1 track').click();
    await waitForRibbons(page);
  });

  test('no control switches views', async ({ page }) => {
    await page.goto(PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    await dismissFullscreenOverlay(page);

    await page.getByLabel('More').click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    const items = await page.getByRole('menuitem').allTextContents();
    const isTuning = (label: string) => /tuning$/i.test(label);
    expect(items.filter((label) => !isTuning(label))).not.toContainEqual(
      expect.stringMatching(VIEW_NAMES),
    );
    await page.keyboard.press('Escape');
    const titles = await page
      .locator('button')
      .evaluateAll((buttons) =>
        buttons.map((b) => `${b.title} ${b.ariaLabel} ${b.textContent}`),
      );
    expect(titles).not.toContainEqual(expect.stringMatching(VIEW_NAMES));

    await page.goto('/settings');
    await expect(page.getByText(/theme|dark/i).first()).toBeVisible();
    await expect(page.locator('body')).not.toHaveText(VIEW_NAMES);
  });
});

test.describe('The runway stands in', () => {
  test('without WebGL2 it shows and plays', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        ...args: Parameters<typeof original>
      ) {
        return args[0] === 'webgl2' ? null : original.apply(this, args);
      } as typeof original;
    });
    const urls = recordRequests(page);
    await page.goto(PROJECT);
    await uploadAudioFile(page, LONG_AUDIO_10S);
    await expectRunway(page);
    expect(urls.filter((url) => STRING_CODE.test(url))).toEqual([]);

    await page.getByTitle('Play').click();
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(0.5);
    await expect
      .poll(() =>
        page.locator('.scrubber__phantom').evaluate((el) => el.scrollTop),
      )
      .toBeGreaterThan(0);
  });

  test('?runway asks for it', async ({ page }) => {
    await page.goto(`${PROJECT}?runway`);
    await uploadAudioFile(page, SHORT_AUDIO);
    await expectRunway(page);
  });

  test('?string is gone, and changes nothing', async ({ page }) => {
    await page.goto(`${PROJECT}?string`);
    await uploadAudioFile(page, SHORT_AUDIO);
    await expectStringMode(page);
  });
});
