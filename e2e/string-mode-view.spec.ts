/**
 * String mode is the timeline's only view, and its look is fixed (spec 010,
 * decisions 12 and 13).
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
import { BAND } from './helpers/bandFixture';
import { getEngineTime } from './helpers/mawimbiBridge';
import {
  expectNotEmpty,
  pictureAt,
  pictureCanvases,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = '/project/test-id';
/** Anything that would offer another view, or to change this one. */
const VIEW_NAMES =
  /runway|string mode|classic|timeline view|switch view|tuning/i;

test.describe('String mode is the view', () => {
  test('a project opens in it', async ({ page }) => {
    await page.goto(PROJECT);
    await uploadAudioFile(page, makeWavFixture(BAND.voice));
    await waitForRibbons(page);
    expectNotEmpty(await pictureAt(page, 1));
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
    await page.getByTitle('Open project', { exact: true }).click();
    await waitForRibbons(page);
  });

  for (const parameter of ['runway', 'string', 'tune']) {
    test(`?${parameter} changes nothing`, async ({ page }) => {
      await page.goto(`${PROJECT}?${parameter}`);
      await uploadAudioFile(page, SHORT_AUDIO);
      await waitForRibbons(page);
      await expect(pictureCanvases(page)).toHaveCount(1);
    });
  }

  test('no control switches or tunes it', async ({ page }) => {
    await page.goto(PROJECT);
    await uploadAudioFile(page, SHORT_AUDIO);
    await waitForRibbons(page);
    await dismissFullscreenOverlay(page);

    await page.getByTitle('More').click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    const items = await page.getByRole('menuitem').allTextContents();
    expect(items).not.toContainEqual(expect.stringMatching(VIEW_NAMES));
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

test('without WebGL2 everything but the picture works', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      return args[0] === 'webgl2' ? null : original.apply(this, args);
    } as typeof original;
  });
  await page.goto(PROJECT);
  await uploadAudioFile(page, LONG_AUDIO_10S);
  await dismissFullscreenOverlay(page);
  await expect(page.getByRole('status')).toContainText('no WebGL 2');

  await page.getByTitle('Play').click();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(0.5);
  await page.locator('.scrubber__phantom').click(); // a tap pauses
  await expect(page.getByTitle('Play')).toBeVisible();

  const before = await getEngineTime(page);
  await page.mouse.wheel(400, 0);
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(before + 1);
});
