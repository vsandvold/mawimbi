import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';

/** Of the width of a slider: what a finger moves from one end to the other. */
const FULL_DRAG_SHARE = 0.9;
/** Up to there it is a tap. The drag counts from where it is passed. */
const START_PX = 6;

export function effectSlider(page: Page, name: string): Locator {
  return page
    .locator('.effects-drawer')
    .getByRole('slider', { name, exact: true });
}

export async function readEffect(page: Page, name: string): Promise<number> {
  const value = await effectSlider(page, name).getAttribute('aria-valuenow');
  return Number(value);
}

/** Drags a slider of the Effects drawer to an amount, from 0 to 100. */
export async function dragEffect(
  page: Page,
  name: string,
  amount: number,
): Promise<void> {
  await holdEffect(page, name, [amount]);
  await page.mouse.up();
}

/** Drags it to one amount after the other, and does not let go. */
export async function holdEffect(
  page: Page,
  name: string,
  amounts: readonly number[],
): Promise<void> {
  const before = await readEffect(page, name);
  const isMore = amounts[0] > before;
  // From the end with the most room. A drag may not leave the window.
  const start = isMore ? 0.05 : 0.95;
  const slider = effectSlider(page, name);
  // Waits until the drawer has opened, and no message lies on top.
  const { width, height } = (await slider.boundingBox())!;
  await slider.hover({ position: { x: start * width, y: height / 2 } });
  const box = (await slider.boundingBox())!;
  const from = box.x + start * box.width;
  const begin = from + (isMore ? START_PX : -START_PX);
  const y = box.y + box.height / 2;
  await page.mouse.down();
  await page.mouse.move(begin, y);
  for (const amount of amounts) {
    const change = ((amount - before) / 100) * FULL_DRAG_SHARE * box.width;
    await page.mouse.move(begin + change, y, { steps: 8 });
    await expect(async () => {
      const off = Math.abs((await readEffect(page, name)) - amount);
      expect(off).toBeLessThanOrEqual(1);
    }).toPass();
  }
}
