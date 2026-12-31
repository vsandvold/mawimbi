/** What the specs of the edit sheet have in common. */
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import {
  expectTrackInFocus,
  passFrames,
  readStage,
  seekAndDraw,
  setZoom,
  stepTrack,
  trackSwitcher,
} from './stringMode';
import { cut, getLevelAt, getPeak } from './measureSound';
import { holdThumb, moveThumb, readScale } from './drawerSlider';
import { catchWavDownload } from './wavFile';

const MIN_TOUCH_PX = 44;
/** A button in the row of a slider may be lower. */
const MIN_ROW_PX = 36;

export type Sound = { samples: Float32Array; sampleRate: number };

/** At a track. A project opens with the mix, and then it is the newest one. */
export async function openSheet(page: Page): Promise<void> {
  await page.getByTitle('Edit').click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
  await leaveMix(page);
}

/** The same for the panel Effects. It opens on the part in view. */
export async function openEffects(page: Page): Promise<void> {
  await page.getByTitle('Effects').click();
  await expect(page.locator('.effects-drawer')).toBeVisible();
  await leaveMix(page);
}

export async function openTrackEffects(page: Page): Promise<void> {
  await openEffects(page);
  await select(page, 'Track');
}

async function leaveMix(page: Page): Promise<void> {
  const stop = await trackSwitcher(page).getAttribute('data-stop');
  if (stop !== 'mix') return;
  const tracks = await getTracks(page);
  await stepTrack(page, 'down');
  await expectTrackInFocus(page, tracks.at(-1)!.trackId);
}

/** A slider, and how far one drag of it goes. */
const SLIDER_STEPS: Record<string, [string, (value: number) => number]> = {
  Lower: ['Pitch', (semitones) => semitones - 1],
  Higher: ['Pitch', (semitones) => semitones + 1],
  // Four of them halve or double it.
  Shorter: ['Stretch', (percent) => toNext5(percent / 2 ** (1 / 4))],
  Longer: ['Stretch', (percent) => toNext5(percent * 2 ** (1 / 4))],
  Softer: ['Volume', (db) => db - 3],
  Louder: ['Volume', (db) => db + 3],
  Earlier: ['Move', (steps) => steps - 1],
  Later: ['Move', (steps) => steps + 1],
};
const toNext5 = (percent: number) => 5 * Math.round(percent / 5);

/** Under "More", where the slider is otherwise. */
const MORE = [
  'On beat',
  'Split',
  'Join',
  'Begin here',
  'End here',
  'Section earlier',
  'Section later',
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
  await holdThumb(page, found, label === 'Stretch');
  const { value } = await readScale(found);
  const goal = change(value);
  await moveThumb(page, found, goal, label === 'Stretch');
  await page.mouse.up();
}

export function slider(page: Page, name: string) {
  return page.locator('.edit-sheet').getByRole('slider', { name });
}

/** Shows what is under "More", or the slider. */
export async function reach(page: Page, name: string): Promise<void> {
  if (SLIDER_STEPS[name]) {
    await chooseMode(page, SLIDER_STEPS[name][0]);
    return;
  }
  const more = button(page, 'More');
  const isInMore = MORE.includes(name);
  const isOpen = (await more.getAttribute('aria-expanded')) === 'true';
  if (isInMore && !isOpen) await more.click();
}

/** What a drag then changes, and the slider. */
export async function chooseMode(page: Page, name: string): Promise<void> {
  await button(page, name).click();
  await expect(slider(page, name)).toBeVisible();
}

/** All of the part, or none of it. Between them, a slider or a finger goes. */
export async function fade(
  page: Page,
  name: 'Fade in' | 'Fade out',
  isFaded = true,
): Promise<void> {
  await chooseMode(page, name);
  await slider(page, name).press(isFaded ? 'End' : 'Home');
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

/** What is said about the selection, beside the transport buttons. */
export function status(page: Page) {
  return page.locator('.edit-status');
}

type Kind = 'Note' | 'Phrase' | 'Section' | 'Track' | 'Mix';

/** From close up to far out: where to look for each kind of part. */
const ZOOMS: Record<Kind, readonly number[]> = {
  Note: [200],
  Phrase: [160, 130, 100, 85, 70, 60, 50],
  Section: [100, 85, 70, 60, 50, 42, 35, 30, 25, 20, 16, 12],
  // The app stops at the whole song.
  Track: [1],
  Mix: [1],
};
const NAMES: Record<Kind, RegExp> = {
  Note: /^(Note|Hit|Chord) \d/,
  Phrase: /^Phrase \d/,
  Section: /^Section \d/,
  Track: /^Whole track$/,
  Mix: /^Whole mix$/,
};
/** A part rests with its end at the beam. As in `getRest`. */
const BEFORE_END_S = 0.04;

export async function expectKind(page: Page, kind: Kind): Promise<void> {
  await expectSelected(page, NAMES[kind]);
}

/** Zooms until a part of this kind is selected, and goes to its end. */
export async function select(page: Page, kind: Kind): Promise<void> {
  for (const zoom of ZOOMS[kind]) {
    await setZoom(page, zoom);
    if (NAMES[kind].test(await selectedName(page).innerText())) break;
  }
  await expectKind(page, kind);
  if (kind === 'Phrase' || kind === 'Section') {
    await seekAndDraw(page, (await readSelection(page)).end - BEFORE_END_S);
  }
  await waitForRest(page);
}

export function readSelection(
  page: Page,
): Promise<{ start: number; end: number }> {
  return page.evaluate(async () => {
    const modulePath = '/src/features/selection/selectedNotes.ts';
    const module: typeof import('../../src/features/selection/selectedNotes') =
      await import(/* @vite-ignore */ modulePath);
    const { start, end } = module.getSelectedNotes()!;
    return { start, end };
  });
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

/** The whole mix is above all tracks. */
export async function goToMix(page: Page): Promise<void> {
  const { length } = await getTracks(page);
  for (let i = 0; i < length; i++) await stepTrack(page, 'up');
  await expectTrackInFocus(page, 'mix');
}

export function button(page: Page, name: string) {
  return page.locator('.edit-sheet').getByRole('button', { name, exact: true });
}

const selectedName = (page: Page) => page.locator('.edit-status__name');

export async function expectSelected(
  page: Page,
  name: string | RegExp,
): Promise<void> {
  await expect(selectedName(page)).toHaveText(name);
}

/**
 * Every button and slider can be hit with a finger, is in view, and shows its
 * label, on both pages of the drawer. */
export async function expectReachable(page: Page): Promise<void> {
  await expectReachableNow(page);
  const more = button(page, 'More');
  await more.click();
  await expectReachableNow(page);
  await more.click();
}

/** The same for the page that is open, also in the drawer Effects. */
export async function expectReachableNow(page: Page): Promise<void> {
  await waitForSheet(page);
  const screen = page.viewportSize()!;
  const buttons = page.locator(
    '.part-drawer button, .part-drawer [data-slot=slider], .bottom-sheet__history button, .track-switcher button',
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

/** It slides to its height when it opens, and when the screen is turned. */
async function waitForSheet(page: Page): Promise<void> {
  const measure = () => page.locator('.bottom-sheet').boundingBox();
  await expect(async () => {
    const before = await measure();
    await passFrames(page, 2);
    expect(await measure()).toEqual(before);
  }).toPass();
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
