/** What the specs of the edit sheet have in common. */
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { passFrames, readStage } from './stringMode';
import { cut, getLevelAt, getPeak } from './measureSound';
import { holdThumb, moveThumb, readScale } from './drawerSlider';
import { catchWavDownload } from './wavFile';

const MIN_TOUCH_PX = 44;
const MIN_ROW_PX = 24;

export type Sound = { samples: Float32Array; sampleRate: number };

export async function openSheet(page: Page): Promise<void> {
  await page.getByTitle('Edit notes').click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
}

/** The drawer Effects, at the track in focus. It opens on the part in view. */
export async function openTrackEffects(page: Page): Promise<void> {
  await page.getByTitle('Show effects').click();
  await expect(page.locator('.effects-drawer')).toBeVisible();
  await select(page, 'Track');
}

/** A slider, and how far one drag of it goes. */
const SLIDER_STEPS: Record<string, [string, (value: number) => number]> = {
  Lower: ['Pitch', (semitones) => semitones - 1],
  Higher: ['Pitch', (semitones) => semitones + 1],
  // Four of them halve or double it. It comes to rest at the next 5 %.
  Shorter: ['Length', (percent) => percent / 2 ** (1 / 4)],
  Longer: ['Length', (percent) => percent * 2 ** (1 / 4)],
  Softer: ['Volume', (db) => db - 3],
  Louder: ['Volume', (db) => db + 3],
  Earlier: ['Time', (steps) => steps - 1],
  Later: ['Time', (steps) => steps + 1],
};
/** Under "More", where the sliders are otherwise. */
const MORE = [
  'Split',
  'Join',
  'Fade in',
  'Fade out',
  'Copy to',
  'Move to',
  'Begin here',
  'End here',
  'Alone',
];

/** A button by its name, or a small change by a slider. One edit for each. */
export async function tap(page: Page, name: string): Promise<void> {
  await reach(page, name);
  if (!SLIDER_STEPS[name]) {
    await button(page, name).click();
    return;
  }
  const [label, change] = SLIDER_STEPS[name];
  const found = slider(page, label);
  await holdThumb(page, found, label === 'Length');
  const { value } = await readScale(found);
  const goal = change(value);
  await moveThumb(page, found, goal, label === 'Length');
  await page.mouse.up();
}

export function slider(page: Page, name: string) {
  return page.locator('.edit-sheet').getByRole('slider', { name });
}

/** Shows the page of the drawer that has it. */
export async function reach(page: Page, name: string): Promise<void> {
  const more = button(page, 'More');
  // Not there while something is to be placed.
  if (!(await more.isVisible())) return;
  const isInMore = MORE.includes(name) || name === 'On beat';
  if (!isInMore && !SLIDER_STEPS[name]) return;
  const isOpen = (await more.getAttribute('aria-expanded')) === 'true';
  if (isOpen !== isInMore) await more.click();
}

/** Whether a tap there would do something. */
export async function expectUsable(
  page: Page,
  name: string,
  isUsable: boolean,
): Promise<void> {
  await reach(page, name);
  if (!SLIDER_STEPS[name]) {
    await expect(button(page, name)).toBeEnabled({ enabled: isUsable });
    return;
  }
  const [label, change] = SLIDER_STEPS[name];
  await expect(async () => {
    const found = slider(page, label);
    const isOff = (await found.getAttribute('aria-disabled')) === 'true';
    const { value, min, max } = await readScale(found);
    const isAtEnd = value === (change(value) > value ? max : min);
    expect(!isOff && !isAtEnd).toBe(isUsable);
  }).toPass();
}

/** What the head of the drawer says about the selection. */
export function status(page: Page) {
  return page.locator('.edit-status');
}

/** A step of the path. It has a number if the beam is in one of them. */
export function step(page: Page, kind: string) {
  return page
    .getByRole('group', { name: 'What is selected' })
    .getByRole('button', { name: new RegExp(`^${kind}( \\d+)?$`) });
}

/** Selects a part of this kind by a tap, and waits until it is shown. */
export async function select(page: Page, kind: string): Promise<void> {
  await step(page, kind).click();
  await expect(step(page, kind)).toHaveAttribute('aria-pressed', 'true');
  await waitForRest(page);
}

/** The picture glides to what was tapped. */
export async function waitForRest(page: Page): Promise<void> {
  await expect(async () => {
    const before = await readStage(page);
    await passFrames(page, 2);
    const { time, params } = await readStage(page);
    expect([time, params.travel]).toEqual([before.time, before.params.travel]);
  }).toPass();
}

/** The whole mix is below the oldest track. */
export async function goToMix(page: Page): Promise<void> {
  const below = page.getByTitle('Track below');
  while (await below.isEnabled()) await below.click();
  await expect(page.locator('.track-switcher__dot--current')).toHaveAttribute(
    'data-dot-of',
    'mix',
  );
}

export function button(page: Page, name: string) {
  return page.locator('.edit-sheet').getByRole('button', { name, exact: true });
}

export async function expectSelected(page: Page, name: string): Promise<void> {
  await expect(page.locator('.edit-status__name')).toHaveText(name);
}

/**
 * Every button and slider can be hit with a finger, is in view, and shows its
 * label, on both pages of the drawer. The sliders are four rows as high as they
 * were before spec 014, which the owner asked to have back.
 */
export async function expectReachable(page: Page): Promise<void> {
  await expectReachableNow(page);
  const more = button(page, 'More');
  if (!(await more.isVisible())) return;
  await more.click();
  await expectReachableNow(page);
  await more.click();
}

/** The same for the page that is open, also in the drawer Effects. */
export async function expectReachableNow(page: Page): Promise<void> {
  const screen = page.viewportSize()!;
  const buttons = page.locator(
    '.part-drawer button, .part-drawer [role=slider], .part-drawer__history button, .track-switcher button',
  );
  for (const found of await buttons.all()) {
    const box = (await found.boundingBox())!;
    const isInRow = await found.evaluate(
      (element) => element.closest('.drawer-slider') !== null,
    );
    expect(box.width).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
    expect(box.height).toBeGreaterThanOrEqual(
      isInRow ? MIN_ROW_PX : MIN_TOUCH_PX,
    );
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
    const isCut = await found.evaluate((element) =>
      [element, ...element.querySelectorAll('span')].some(
        (part) => part.scrollWidth > part.clientWidth,
      ),
    );
    expect(isCut, await found.innerText()).toBe(false);
  }
  // Nothing may lie on top of it. In Safari's engine, Redo once did.
  await page.locator('.bottom-sheet').getByTitle('Close').click({
    trial: true,
    timeout: 2000,
  });
}

export function isPlaying(page: Page): Promise<boolean> {
  return page.getByTitle('Pause').isVisible();
}

/** An edit is played. Whoever has heard enough of it stops it. */
export async function stopListening(page: Page): Promise<void> {
  await page.getByTitle('Pause').click();
  await expect.poll(() => isPlaying(page)).toBe(false);
}

export function getTracks(page: Page) {
  return page.evaluate(() => window.__mawimbi!.project!.getState().tracks);
}

export async function exportSound(page: Page): Promise<Sound> {
  const { wav } = await catchWavDownload(page, () =>
    page.evaluate(() => window.__mawimbi!.project!.exportMix()),
  );
  // A message stays for as long as the mouse is on it, and covers the buttons.
  await page.mouse.move(0, 0);
  return { samples: wav.channels[0], sampleRate: wav.sampleRate };
}

export function levelIn(
  { samples, sampleRate }: Sound,
  [from, to]: [number, number],
  frequencyHz: number,
): number {
  return getLevelAt(
    cut(samples, sampleRate, from, to),
    sampleRate,
    frequencyHz,
  );
}

export function expectSame(a: Sound, b: Sound, from: number, to: number): void {
  const [x, y] = [a, b].map(({ samples, sampleRate }) =>
    cut(samples, sampleRate, from, to),
  );
  const difference = x.map((sample, i) => sample - y[i]);
  // An exported file is rounded to 16 bits.
  expect(getPeak(difference)).toBeLessThan(2 / 32768);
}

/** A click is a jump from one sample to the next. */
export function getLargestStep({ samples }: Sound): number {
  return getPeak(samples.subarray(1).map((sample, i) => sample - samples[i]));
}
