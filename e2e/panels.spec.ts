import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO,
  test,
  uploadAudioFile,
} from './fixtures';
import { type Page } from '@playwright/test';
import { expectTracks } from './helpers/stringMode';

const HEADER_PX = 56;
/** The button in the toolbar, and the name of the panel. */
const PANELS = [
  ['Mixer', 'Mixer'],
  ['Lyrics', 'Lyrics'],
  ['Edit', 'Edit'],
  ['Effects', 'Effects'],
  ['Ask for a change', 'Ask for a change'],
  ['Recording', 'Recording'],
];

for (const { size, content } of [
  { size: { width: 360, height: 640 }, content: 280 },
  { size: { width: 740, height: 360 }, content: 160 },
])
  test(`all panels have the same header and height at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    const panel = page.locator('.bottom-sheet');
    const header = panel.locator('.bottom-sheet__header');
    for (const [button, name] of PANELS) {
      await page.getByTitle(button).click();
      await expect(header.getByRole('heading')).toHaveText(name);
      await expect(header).toHaveText(name);
      await expect(header.getByRole('button')).toHaveCount(3);
      await expect
        .poll(async () => (await panel.boundingBox())!.height)
        .toBe(HEADER_PX + content);
      await header.getByTitle('Close').click();
      await expect(panel).toHaveCount(0);
    }
  });

test.describe('one panel', () => {
  const HEIGHT = 780;
  const USUAL = HEADER_PX + 280;

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: HEIGHT });
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await page.getByTitle('Mixer').click();
    await expectPanelHeight(page, USUAL);
  });

  test('its header can be dragged up, and down to the header alone', async ({
    page,
  }) => {
    const highest = HEADER_PX + Math.round(0.85 * HEIGHT);
    await dragHeader(page, -250);
    await expectPanelHeight(page, highest);
    await dragHeader(page, highest - USUAL);
    await expectPanelHeight(page, USUAL);
    await dragHeader(page, USUAL - HEADER_PX);
    await expectPanelHeight(page, HEADER_PX);
  });

  test('it comes in from below, and never higher than it rests', async ({
    page,
  }) => {
    await page.keyboard.press('Escape');
    const tops = await page.evaluate(async () => {
      document.querySelector<HTMLElement>('[title=Mixer]')!.click();
      const found: number[] = [];
      const start = performance.now();
      while (performance.now() - start < 1_000) {
        await new Promise(requestAnimationFrame);
        const sheet = document.querySelector('.bottom-sheet');
        if (sheet) found.push(sheet.getBoundingClientRect().top);
      }
      return found;
    });
    const rest = HEIGHT - USUAL;
    expect(tops[0]).toBeGreaterThan(rest + 50);
    expect(tops.at(-1)).toBe(rest);
    expect(Math.min(...tops)).toBe(rest);
  });

  test('a quick swipe down closes it', async ({ page }) => {
    // Again if the machine was too slow for it to be quick.
    await expect(async () => {
      await swipeHeaderDown(page);
      await expect(page.locator('.bottom-sheet')).toHaveCount(0, {
        timeout: 1_000,
      });
    }).toPass({ timeout: 15_000 });
  });

  test('Escape closes it, but first the menu in it', async ({ page }) => {
    const panel = page.locator('.bottom-sheet');
    await panel.locator('.channel__instrument').click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('Escape lets go of a track before it closes the panel', async ({
    page,
  }) => {
    const panel = page.locator('.bottom-sheet');
    const handle = panel.getByTitle('Move');
    await handle.focus();
    await page.keyboard.press('Enter');
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(handle).not.toHaveAttribute('aria-pressed', 'true');
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('opened with the keyboard, it has the focus, and gives it back', async ({
    page,
  }) => {
    await page.keyboard.press('Escape');
    const button = page.getByTitle('Mixer');
    await button.focus();
    await page.keyboard.press('Enter');
    const panel = page.locator('.bottom-sheet');
    await expect(panel.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });
});

for (const [width, height] of [
  [740, 360],
  [932, 430],
  [800, 500],
])
  test(`the buttons for the tracks are clear of the song strip at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await page.getByTitle('Effects').click();
    const parts = ['Track above', 'Track below'].map((title) =>
      page.getByTitle(title),
    );
    parts.push(page.locator('.track-switcher__icon'));
    const others = ['.overview-strip', '.floating-toolbar'].map((selector) =>
      page.locator(selector),
    );
    await expect(async () => {
      for (const part of parts) {
        const box = (await part.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        for (const other of others) {
          expect(isOverlapping(box, (await other.boundingBox())!)).toBe(false);
        }
      }
    }).toPass({ timeout: 5_000 });
  });

for (const [side, distance] of [
  ['left', -150],
  ['right', 150],
] as const)
  test(`a message is at the bottom, and a swipe to the ${side} closes it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    const message = page.locator('[data-sonner-toast][data-type="success"]');
    await expect(message).toHaveAttribute('data-y-position', 'bottom');
    const box = (await message.boundingBox())!;
    expect(box.y).toBeGreaterThan(320);
    await expect(message.getByLabel('Close toast')).toBeVisible();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + distance, y, { steps: 10 });
    await page.mouse.up();
    // Sooner than it would close by itself, for which the mouse is in the way.
    await expect(message).toHaveCount(0, { timeout: 1_500 });
  });

const getGrip = async (page: Page) => {
  const box = (await page.locator('.bottom-sheet__header').boundingBox())!;
  return { x: box.x + 100, y: box.y + 4 };
};

/** Slowly, and at rest in the end, or it is a swipe. */
async function dragHeader(page: Page, distance: number): Promise<void> {
  const { x, y } = await getGrip(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + distance, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

/** With a finger, which the browser follows wherever it goes. */
async function swipeHeaderDown(page: Page): Promise<void> {
  const { x, y } = await getGrip(page);
  const client = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at === undefined ? [] : [{ x, y: y + at }],
    });
  await send('touchStart', 0);
  for (const distance of [20, 60, 120, 180]) await send('touchMove', distance);
  await send('touchEnd');
  await client.detach();
}

/** At rest, and all of it in view. */
async function expectPanelHeight(page: Page, height: number): Promise<void> {
  const { height: screen } = page.viewportSize()!;
  await expect
    .poll(() => page.locator('.bottom-sheet').boundingBox())
    .toMatchObject({ y: screen - height, height });
}

type Box = { x: number; y: number; width: number; height: number };

function isOverlapping(a: Box, b: Box): boolean {
  const isBeside = a.x + a.width <= b.x || b.x + b.width <= a.x;
  const isAboveOrBelow = a.y + a.height <= b.y || b.y + b.height <= a.y;
  return !isBeside && !isAboveOrBelow;
}
