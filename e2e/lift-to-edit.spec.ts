/**
 * Changing a part by holding and dragging it, or by the slider of the drawer
 * Edit (spec 016). What a finger does is measured in the exported sound.
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
  touchTimeline,
  type Touches,
} from './fixtures';
import {
  chooseMode,
  expectSame,
  exportSound,
  getTracks,
  goToMix,
  isPlaying,
  levelIn,
  openSheet,
  select,
  slider,
  type Sound,
  tap,
} from './helpers/editSheet';
import { getTrack } from './helpers/drawerSlider';
import { cut, getOnsetTimes, getTuningCents } from './helpers/measureSound';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import {
  expectTracks,
  readStage,
  scrubTo,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'lift-to-edit', title: 'Lift to edit' };
const TRACK = 'track-0';
const BEAT_S = 0.5;
const NOTE_S = 0.5;
const PAUSE_S = 1;
const NOTE_EVERY_S = NOTE_S + PAUSE_S;
const MIDIS = [60, 64, 67];
const SECONDS = MIDIS.length * NOTE_EVERY_S;
/** The one in the middle, with silence on both sides. */
const HELD = 1;
const HELD_START_S = HELD * NOTE_EVERY_S;
const HELD_END_S = HELD_START_S + NOTE_S;

const HOLD_MS = 450;
/** Before it, a movement means nothing. */
const THRESHOLD_PX = 10;
const PX_PER_SEMITONE = 13;
const PX_PER_BEAT = 48;
/** From half to double, on each side. */
const PX_PER_DOUBLE = 125;
/** Left of the beam, with room to all sides. */
const FINGER = { x: 0.3, y: 0.6 };

const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await listenToOutput(page);
  await openNotes(page);
});

test('held and dragged up, a note is higher, and is heard on the way', async ({
  page,
}) => {
  const before = await exportSound(page);
  await holdNote(page, 'Pitch');
  await hold(page, async ({ slideTo, lift }) => {
    await expect(lifted(page)).toHaveText('Note 2');
    await slideTo(await away(page, { up: 2 * PX_PER_SEMITONE }));
    await expect(lifted(page)).toHaveText('+2 semitones');
    await expect
      .poll(() => getOutputLevel(page, toHz(MIDIS[HELD] + 2)), {
        intervals: [20],
      })
      .toBeGreaterThan(0.01);
    // Not an edit yet.
    expect(await getClips(page)).toBeUndefined();
    await lift();
  });
  await expect(lifted(page)).toBeHidden();
  await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuenow', '2');

  const after = await exportSound(page);
  const span = [HELD_START_S + 0.05, HELD_END_S - 0.05] as const;
  const heard = cut(after.samples, after.sampleRate, ...span);
  const cents = getTuningCents(heard, after.sampleRate, toHz(MIDIS[HELD] + 2));
  expect(Math.abs(cents)).toBeLessThan(10);
  expectSame(before, after, 0, HELD_START_S - 0.02);
  expectSame(before, after, 2 * NOTE_EVERY_S - 0.02, SECONDS);
  await expectOneStep(page);
});

test('dragged to the right or up, a note is a beat later', async ({ page }) => {
  const before = await exportSound(page);
  await holdNote(page, 'Move');
  await hold(page, async ({ slideTo, lift }) => {
    // The direction that it begins in counts, and the other one no more.
    await slideTo(await away(page, { right: PX_PER_BEAT / 2 }));
    await slideTo(await away(page, { right: PX_PER_BEAT, up: 60 }));
    await expect(lifted(page)).toHaveText('+1 beat');
    await lift();
  });
  await expect(slider(page, 'Move')).toHaveAttribute(
    'aria-valuetext',
    '+1 beat',
  );

  const after = await exportSound(page);
  const [was, is] = [before, after].map(findOnsets);
  expect(is).toHaveLength(MIDIS.length);
  expect(Math.abs(is[HELD] - was[HELD] - BEAT_S)).toBeLessThan(0.005);
  expect(is[2]).toBeCloseTo(was[2], 2);
  await expectOneStep(page);
  await expect(slider(page, 'Move')).toHaveAttribute('aria-valuetext', '0');

  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { up: PX_PER_BEAT }));
    await expect(lifted(page)).toHaveText('+1 beat');
    await slideTo(await away(page, { up: -PX_PER_BEAT }));
    await expect(lifted(page)).toHaveText('−1 beat');
    await slideTo(await away(page, {}));
    await expect(lifted(page)).toHaveText('Where it was');
    await lift();
  });
  expect(await getClips(page)).toBeUndefined();
});

test('stretched, a note is twice as long, and a second finger does nothing', async ({
  page,
}) => {
  await holdNote(page, 'Stretch');
  const { zoom } = await readView(page);
  await hold(page, async ({ put, slideTo, lift }) => {
    const second = { ...FINGER, y: FINGER.y - 0.2 };
    await put(FINGER, second);
    await slideTo(FINGER, { ...second, y: second.y - 0.1 });
    await expect(lifted(page)).toHaveText('Note 2');
    const goal = await away(page, { right: PX_PER_DOUBLE });
    await slideTo(goal, second);
    await expect(lifted(page)).toHaveText('200 %');
    expect((await readView(page)).zoom).toBe(zoom);
    await lift();
  });

  const { samples, sampleRate } = await exportSound(page);
  const last = cut(samples, sampleRate, HELD_END_S + 0.3, HELD_END_S + 0.45);
  expect(
    Math.abs(getTuningCents(last, sampleRate, toHz(MIDIS[HELD]))),
  ).toBeLessThan(10);
  await expectOneStep(page);
});

test('cloned, a note stays, and there is another one', async ({ page }) => {
  const before = await exportSound(page);
  await holdNote(page, 'Clone');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { right: 1.5 * PX_PER_BEAT }));
    await expect(lifted(page)).toHaveText('+1½ beats');
    // Only the picture shows it.
    expect(await getClips(page)).toBeUndefined();
    await lift();
  });
  const after = await exportSound(page);
  const [was, is] = [before, after].map(findOnsets);
  expect(is).toHaveLength(MIDIS.length + 1);
  const added = was[HELD] + 1.5 * BEAT_S;
  expect(Math.abs(is[HELD + 1] - added)).toBeLessThan(0.005);
  const [first, second] = [was[HELD], added].map((time) =>
    getTuningCents(
      cut(after.samples, after.sampleRate, time + 0.05, time + 0.4),
      after.sampleRate,
      toHz(MIDIS[HELD]),
    ),
  );
  expect(Math.abs(first)).toBeLessThan(10);
  expect(Math.abs(second)).toBeLessThan(10);
  // The next copy is made from this one.
  await expect(slider(page, 'Clone')).toHaveAttribute('aria-valuenow', '0');
  await expectOneStep(page);
});

test('softer and faded, by the same drag', async ({ page }) => {
  const before = await exportSound(page);
  const level = (sound: Sound, at: number) =>
    levelIn(sound, [at - 0.03, at + 0.03], toHz(MIDIS[HELD]));
  const ratio = (after: Sound, at: number) =>
    level(after, at) / level(before, at);
  await holdNote(page, 'Volume');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { up: -48 }));
    await expect(lifted(page)).toHaveText('−6 dB');
    await lift();
  });
  const softer = await exportSound(page);
  expect(ratio(softer, HELD_START_S + 0.25)).toBeCloseTo(0.5, 1);
  await expectOneStep(page);

  await chooseMode(page, 'Fade out');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { right: 999 }));
    await expect(lifted(page)).toHaveText(/^0\.5\d s$/);
    await lift();
  });
  const faded = await exportSound(page);
  expect(ratio(faded, HELD_START_S + 0.1)).toBeGreaterThan(0.7);
  expect(ratio(faded, HELD_START_S + 0.4)).toBeLessThan(0.3);
  await expect(undoButton(page)).toBeEnabled();
  await undoButton(page).click();
  await expect(slider(page, 'Fade out')).toHaveAttribute('aria-valuenow', '0');
});

test('a touch that the system takes away changes nothing', async ({ page }) => {
  await holdNote(page, 'Pitch');
  await hold(page, async ({ slideTo, cancel }) => {
    await slideTo(await away(page, { up: 4 * PX_PER_SEMITONE }));
    await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuenow', '4');
    await cancel();
  });
  await expect(lifted(page)).toBeHidden();
  await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuenow', '0');
  expect(await getClips(page)).toBeUndefined();
  await expect(undoButton(page)).toBeDisabled();
});

test('a phrase that gets longer does not move the view', async ({ page }) => {
  await scrubTo(page, HELD_START_S + 0.2);
  await openSheet(page);
  await select(page, 'Phrase');
  const before = await readView(page);
  await chooseMode(page, 'Stretch');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { right: 40 }));
    expect(await readView(page)).toEqual(before);
    await lift();
  });
  await expect.poll(() => getClips(page)).toBeDefined();
  // It is played once, and comes back.
  await expect.poll(() => isPlaying(page)).toBe(true);
  await expect.poll(() => isPlaying(page)).toBe(false);
  await expect(async () => {
    const { time, zoom } = await readView(page);
    expect(zoom).toBe(before.zoom);
    expect(time).toBeCloseTo(before.time, 6);
  }).toPass();
});

test('a slider follows the finger, and is one edit', async ({ page }) => {
  await holdNote(page, 'Volume');
  const volume = slider(page, 'Volume');
  const box = (await volume.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(x - i * 10, y);
  const shown = Number(await volume.getAttribute('aria-valuenow'));
  expect(shown).toBeLessThan(-5);
  expect(await getClips(page)).toBeUndefined();
  await page.mouse.up();
  await expect
    .poll(async () =>
      (await getClips(page))?.map(({ gainDb = 0 }) => gainDb).filter(Boolean),
    )
    .toEqual([shown]);
  await expectOneStep(page);

  // For what a drag is too rough for.
  await volume.press('ArrowRight');
  await expect(volume).toHaveAttribute('aria-valuenow', '1');
});

/** The slider is there, but a drag of it only says why. */
async function expectReason(
  page: Page,
  name: string,
  reason: string,
): Promise<void> {
  const found = slider(page, name);
  await expect(found).toHaveAttribute('aria-disabled', 'true');
  const box = (await getTrack(found).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, y, { steps: 4 });
  await page.mouse.up();
  const message = page.locator('[data-sonner-toast]');
  await expect(message).toHaveText(reason);
  // It lies on the lowest slider, until it closes by itself.
  await message.getByLabel('Close toast').click();
  await expect(message).toHaveCount(0);
}

test('what cannot be changed says why', async ({ page }) => {
  await holdNote(page, 'Stretch');
  await select(page, 'Track');
  await expectReason(page, 'Stretch', 'Not for a whole track yet');
  await chooseMode(page, 'Pitch');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { up: PX_PER_SEMITONE }));
    await expect(lifted(page)).toHaveText('+1 semitone');
    await lift();
  });
  await expect
    .poll(async () => (await getTracks(page))[0].pitchSemitones)
    .toBe(1);

  await goToMix(page);
  await select(page, 'Mix');
  // It is still what was chosen for the track.
  await expectReason(page, 'Pitch', 'Not for the mix yet');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { up: PX_PER_SEMITONE }));
    await expect(lifted(page)).toHaveText('Not for the mix yet');
    await lift();
  });
  await chooseMode(page, 'Clone');
  await expectReason(page, 'Clone', 'Only for a section');
  await tap(page, 'Softer');
  await expect
    .poll(async () => (await getClips(page))?.map(({ gainDb }) => gainDb))
    .toEqual([-3]);
});

test('a hint names each gesture until it was used', async ({ page }) => {
  await openSheet(page);
  const hint = page.locator('.gesture-hint');
  await expect(hint).toContainText('Pinch');
  await page.evaluate(() =>
    localStorage.setItem(
      'mawimbi-used-gestures',
      JSON.stringify(['pinch', 'track', 'swipe']),
    ),
  );
  await page.reload();
  await expectTracks(page, 1);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 1);
  await holdNote(page);
  await expect(hint).toContainText('Hold');
  await hold(page, async ({ slideTo, lift }) => {
    await slideTo(await away(page, { up: PX_PER_SEMITONE }));
    await lift();
  });
  await expect(hint).toHaveCount(0);
});

async function openNotes(page: Page): Promise<void> {
  const file = makeWavFixture(
    MIDIS.flatMap((midi) => [
      { kind: 'note' as const, seconds: NOTE_S, midis: [midi] },
      { kind: 'silence' as const, seconds: PAUSE_S },
    ]),
  );
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file, duration: SECONDS, instrument: 'vocals' }],
  });
  await seedAnalysis(page, TRACK, {
    notes: MIDIS.map((midi, i) => ({
      midi,
      start: i * NOTE_EVERY_S,
      seconds: NOTE_S,
    })),
    beatSeconds: BEAT_S,
    seconds: SECONDS,
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 1);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 1);
}

/** Selects the one in the middle. */
async function holdNote(page: Page, mode = 'Volume'): Promise<void> {
  await scrubTo(page, HELD_START_S + 0.05);
  await openSheet(page);
  await select(page, 'Note');
  await chooseMode(page, mode);
}

/** Puts a finger down for so long that it holds what is selected. */
function hold(page: Page, gesture: (touches: Touches) => Promise<void>) {
  return touchTimeline(page, async (touches) => {
    await touches.put(FINGER);
    await page.waitForTimeout(HOLD_MS);
    await expect(lifted(page)).toBeVisible();
    await gesture(touches);
  });
}

/** From where the finger was put down, once it is far enough to count. */
async function away(
  page: Page,
  { up = 0, right = 0 }: { up?: number; right?: number },
) {
  const box = (await page.locator('.scrubber__phantom').boundingBox())!;
  const pass = (px: number) =>
    px === 0 ? 0 : px + Math.sign(px) * THRESHOLD_PX;
  return {
    x: FINGER.x + pass(right) / box.width,
    y: FINGER.y - pass(up) / box.height,
  };
}

const lifted = (page: Page) => page.locator('.lifted-part__text');
const undoButton = (page: Page) =>
  page.locator('.bottom-sheet__history').getByTitle('Undo');

/** Everything is as it was after one undo. */
async function expectOneStep(page: Page): Promise<void> {
  await undoButton(page).click();
  await expect.poll(() => getClips(page)).toBeUndefined();
  await expect(undoButton(page)).toBeDisabled();
}

async function readView(page: Page) {
  const { time, params } = await readStage(page);
  return { time, zoom: params.travel };
}

const findOnsets = ({ samples, sampleRate }: Sound) =>
  getOnsetTimes(samples, sampleRate);

async function getClips(page: Page) {
  return (await getTracks(page))[0].clips;
}
