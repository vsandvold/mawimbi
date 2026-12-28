/** What the specs of the edit sheet have in common. */
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { passFrames, readStage } from './stringMode';
import { cut, getLevelAt, getPeak } from './measureSound';
import { catchWavDownload } from './wavFile';

export type Sound = { samples: Float32Array; sampleRate: number };

export async function openSheet(page: Page): Promise<void> {
  await page.getByTitle('Edit notes').click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
}

export async function tap(page: Page, name: string): Promise<void> {
  await button(page, name).click();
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
  await expect(page.locator('.edit-sheet__name')).toHaveText(name);
}

/** Every button can be hit with a finger, is in view, and shows its label. */
export async function expectReachable(page: Page): Promise<void> {
  const screen = page.viewportSize()!;
  const buttons = page.locator(
    '.edit-sheet button, .edit-sheet__history button, .track-switcher button',
  );
  for (const found of await buttons.all()) {
    const box = (await found.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
    const isCut = await found.evaluate(
      (element) => element.scrollWidth > element.clientWidth,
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
