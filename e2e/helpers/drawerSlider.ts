/** Dragging the sliders of the drawers Edit and Effects. */
import type { Locator, Page } from '@playwright/test';

/** As wide as in `DrawerSlider`. Its middle is at the value. */
const THUMB_PX = 16;

type Scale = { value: number; min: number; max: number };

export async function readScale(slider: Locator): Promise<Scale> {
  const [value, min, max] = await Promise.all(
    ['now', 'min', 'max'].map(async (name) =>
      Number(await slider.getAttribute(`aria-value${name}`)),
    ),
  );
  return { value, min, max };
}

/** Presses the thumb, which changes nothing yet. */
export async function holdThumb(
  page: Page,
  slider: Locator,
  isLog = false,
): Promise<void> {
  // Waits until the drawer has opened, and no message lies on top.
  await slider.hover();
  const { value } = await readScale(slider);
  await moveThumb(page, slider, value, isLog);
  await page.mouse.down();
}

/** Moves the mouse to where the thumb is at a value. */
export async function moveThumb(
  page: Page,
  slider: Locator,
  goal: number,
  isLog = false,
): Promise<void> {
  const { min, max } = await readScale(slider);
  const box = (await slider.boundingBox())!;
  const scale = isLog ? Math.log : (value: number) => value;
  const share = (scale(goal) - scale(min)) / (scale(max) - scale(min));
  const limited = Math.min(1, Math.max(0, share));
  const x = box.x + THUMB_PX / 2 + limited * (box.width - THUMB_PX);
  await page.mouse.move(x, box.y + box.height / 2, { steps: 8 });
}
