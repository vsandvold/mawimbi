import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO,
  test,
  uploadAudioFile,
} from './fixtures';
import { type Page } from '@playwright/test';
import { expectTracks } from './helpers/stringMode';

const HEADER_PX = 64;
/** The button in the toolbar, and the name of the panel. */
const PANELS = [
  ['Mixer', 'Mixer'],
  ['Lyrics', 'Lyrics'],
  ['Edit', 'Edit'],
  ['Effects', 'Effects'],
  ['Ask for a change', 'Ask for a change'],
  ['Recording', 'Recording'],
];

for (const { size, height } of [
  { size: { width: 360, height: 640 }, height: HEADER_PX + 280 },
  { size: { width: 740, height: 360 }, height: 56 + 160 },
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
        .toBe(height);
      await header.getByTitle('Close').click();
      await expect(panel).toHaveCount(0);
    }
  });

test.describe('one panel', () => {
  const HEIGHT = 780;
  const USUAL = HEADER_PX + 280;
  // CI draws about one frame a second, so a panel is followed until it rests,
  // not for as long as it takes elsewhere.
  const FRAMES_AT_REST = 5;
  const MOVE_TIMEOUT_MS = 15_000;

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
    const rest = HEIGHT - USUAL;
    const tops = await page.evaluate(
      async ({ rest, frames, timeout }) => {
        document.querySelector<HTMLElement>('[title=Mixer]')!.click();
        const found: number[] = [];
        const start = performance.now();
        const isAtRest = () =>
          found.length >= frames &&
          found.slice(-frames).every((top) => top === rest);
        while (!isAtRest() && performance.now() - start < timeout) {
          await new Promise(requestAnimationFrame);
          const sheet = document.querySelector('.bottom-sheet');
          if (sheet) found.push(sheet.getBoundingClientRect().top);
        }
        return found;
      },
      { rest, frames: FRAMES_AT_REST, timeout: MOVE_TIMEOUT_MS },
    );
    expect(tops[0]).toBeGreaterThan(rest + 50);
    expect(tops.at(-1)).toBe(rest);
    expect(Math.min(...tops)).toBe(rest);
  });

  test('the timeline and the transport buttons move with it', async ({
    page,
  }) => {
    // What stands on the panel, and what reaches down to it.
    const TRANSPORT_PX = 72;
    const TOOLBAR_PX = 88;
    const measure = () =>
      page.evaluate(() => {
        const find = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect();
        return {
          stage: find('.string-mode__stage')!.bottom,
          dock: find('.toolbar-dock')!.top,
          panel: find('.bottom-sheet')?.top ?? null,
        };
      });
    const traceClick = (title: string) =>
      page.evaluate(async (title) => {
        document.querySelector<HTMLElement>(`[title=${title}]`)!.click();
        const found: { stage: number; dock: number }[] = [];
        const start = performance.now();
        while (performance.now() - start < 1_000) {
          await new Promise(requestAnimationFrame);
          const find = (selector: string) =>
            document.querySelector(selector)!.getBoundingClientRect();
          found.push({
            stage: find('.string-mode__stage').bottom,
            dock: find('.toolbar-dock').top,
          });
        }
        return found;
      }, title);
    const rest = HEIGHT - USUAL;
    const closed = HEIGHT - TOOLBAR_PX;
    const expectTogether = (frames: { stage: number; dock: number }[]) => {
      for (const { stage, dock } of frames) {
        const share = (dock - rest) / (closed - rest);
        const expected =
          rest - TRANSPORT_PX + share * (closed - rest + TRANSPORT_PX);
        expect(Math.abs(stage - expected)).toBeLessThan(3);
      }
    };
    const closing = await traceClick('Close');
    expect(closing.at(-1)).toEqual({ stage: closed, dock: closed });
    expectTogether(closing);
    const opening = await traceClick('Mixer');
    expect(opening.at(-1)).toEqual({ stage: rest - TRANSPORT_PX, dock: rest });
    expectTogether(opening);

    // Under a finger as well, and it stays where the panel is let go.
    const { x, y } = await getGrip(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const distance of [40, 120, 200]) {
      await page.mouse.move(x, y + distance, { steps: 4 });
      await expect(async () => {
        const { stage, dock, panel } = await measure();
        expect(panel).toBeGreaterThan(rest + distance / 2);
        expect(Math.abs(dock - panel!)).toBeLessThan(1);
        expect(Math.abs(stage - (panel! - TRANSPORT_PX))).toBeLessThan(1);
      }).toPass({ timeout: 5_000 });
    }
    await page.waitForTimeout(150);
    await page.mouse.up();
    const low = HEIGHT - HEADER_PX;
    await expect.poll(measure).toEqual({
      stage: low - TRANSPORT_PX,
      dock: low,
      panel: low,
    });
  });

  test('beside the tracks of the mixer, a finger can scroll', async ({
    page,
  }) => {
    const row = (await page.locator('.mixer__channel').boundingBox())!;
    const free = 390 - row.x - row.width;
    expect(free).toBeGreaterThanOrEqual(40);
    const isFree = await page.evaluate(
      ([x, y]) => !document.elementFromPoint(x, y)!.closest('.mixer__channel'),
      [390 - free / 2, row.y + row.height / 2],
    );
    expect(isFree).toBe(true);
  });

  test('all panels undo and redo the same edits', async ({ page }) => {
    const panel = page.locator('.bottom-sheet');
    const getTrack = () =>
      page.evaluate(
        () => window.__mawimbi!.project!.getState().tracks[0] ?? null,
      );
    const { volume, trackId } = (await getTrack())!;
    const edited = volume === 40 ? 50 : 40;
    await page.evaluate(
      ([trackId, volume]) =>
        window.__mawimbi!.project!.edit([
          ['SET_TRACK_VOLUME', { trackId, volume }],
        ]),
      [trackId, edited] as const,
    );
    const titles = PANELS.map(([title]) => title);
    let isUndone = false;
    for (const title of titles) {
      if (await panel.isVisible()) await panel.getByTitle('Close').click();
      await expect(panel).toHaveCount(0);
      // Nowhere else.
      await expect(page.getByTitle(/^(Undo|Redo)$/)).toHaveCount(0);
      await page.getByTitle(title).click();
      await panel.getByTitle(isUndone ? 'Redo' : 'Undo').click();
      isUndone = !isUndone;
      const expected = isUndone ? volume : edited;
      await expect.poll(async () => (await getTrack())!.volume).toBe(expected);
    }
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

/** Android's swipe bar. A finger that begins there belongs to the system. */
const SWIPE_BAR_PX = 24;

for (const size of [
  { width: 360, height: 640 },
  { width: 740, height: 360 },
])
  test(`nothing to touch is under the swipe bar at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { bottom: SWIPE_BAR_PX, bottomMax: SWIPE_BAR_PX },
    });
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    const limit = size.height - SWIPE_BAR_PX;
    const getBottom = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!;
      return box.y + box.height;
    };
    for (const button of await page
      .locator('.toolbar-sheet__row:first-child button')
      .all()) {
      const box = (await button.boundingBox())!;
      expect(box.y + box.height).toBeLessThan(limit);
    }
    for (const [button] of PANELS) {
      await page.getByTitle(button).click();
      // What does not fit is scrolled, and is cut off above the bar.
      await expect.poll(() => getBottom('.bottom-sheet')).toBe(limit);
      // Below it, the panel goes on.
      const isFilled = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest('.bottom-sheet-popup') !==
          null,
        [size.width / 2, size.height - 2],
      );
      expect(isFilled).toBe(true);
      await page.locator('.bottom-sheet').getByTitle('Close').click();
      await expect(page.locator('.bottom-sheet')).toHaveCount(0);
    }
    // Also a panel that is dragged down to its header.
    await page.getByTitle('Mixer').click();
    await expect.poll(() => getBottom('.bottom-sheet')).toBe(limit);
    const { height } = (await page.locator('.bottom-sheet').boundingBox())!;
    const header = (await page.locator('.bottom-sheet__header').boundingBox())!;
    await dragHeader(page, height - header.height);
    await expect
      .poll(async () => (await page.locator('.bottom-sheet').boundingBox())!)
      .toMatchObject({ height: header.height });
    await expect.poll(() => getBottom('.bottom-sheet')).toBe(limit);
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
