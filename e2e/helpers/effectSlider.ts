import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { holdThumb, moveThumb, readScale } from './drawerSlider';

export function effectSlider(page: Page, name: string): Locator {
  return page
    .locator('.effects-drawer')
    .getByRole('slider', { name, exact: true });
}

export async function readEffect(page: Page, name: string): Promise<number> {
  return (await readScale(effectSlider(page, name))).value;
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
  const slider = effectSlider(page, name);
  await holdThumb(page, slider);
  for (const amount of amounts) {
    await moveThumb(page, slider, amount);
    await expect(async () => {
      const off = Math.abs((await readEffect(page, name)) - amount);
      expect(off).toBeLessThanOrEqual(1);
    }).toPass();
  }
}
