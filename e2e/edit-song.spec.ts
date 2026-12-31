/**
 * Arranging the song by the buttons of the edit sheet, on a phone (spec 013,
 * goals 6 to 9).
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import {
  button,
  chooseMode,
  expectReachable,
  expectSame,
  expectSelected,
  expectUsable,
  exportSound,
  fade,
  getLargestStep,
  getTracks,
  isPlaying,
  levelIn,
  goToMix,
  openSheet,
  select,
  slider,
  status,
  stopListening,
  type Sound,
  tap,
} from './helpers/editSheet';
import { holdThumb, moveThumb } from './helpers/drawerSlider';
import { touchTap } from './helpers/gestures';
import { getEngineTime } from './helpers/mawimbiBridge';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import {
  expectTracks,
  readStage,
  scrubTo,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'edit-song', title: 'Edit song' };
const PHONE = { width: 360, height: 640 };
/** Fast, so that the parts are short. */
const BEAT_S = 0.25;
/** Four sections: each has a tone of its own in both tracks. */
const PART_S = 16 * BEAT_S;
const LEAD = [72, 76, 79, 83];
const BASS = [45, 50, 52, 57];
const SECONDS = LEAD.length * PART_S;
const ONSET_LEAD_S = 0.013;

const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** CI draws without a graphics card, and takes twice as long as here. */
test.describe.configure({ timeout: 60_000 });

test.use({ viewport: PHONE, hasTouch: true });

for (const screen of [PHONE, { width: 568, height: 320 }]) {
  test(`all controls are large enough for a finger, and in view, ${screen.width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize(screen);
    await openSong(page);
    await openSheet(page);
    for (const width of ['Note', 'Section', 'Track'] as const) {
      await select(page, width);
      await expectReachable(page);
    }
    await goToMix(page);
    for (const width of ['Mix', 'Section'] as const) {
      await select(page, width);
      await expectReachable(page);
    }
  });
}

test.describe('a part of the whole song', () => {
  test('is a section, or everything', async ({ page }) => {
    await openSong(page);
    await openSheet(page);
    await goToMix(page);
    await select(page, 'Section');
    await expectSelected(page, 'Section 1');
    await expect(status(page)).toContainText('0:00.0 – 0:04.0 · 16 beats');
    await expectFrame(page, 0, PART_S);

    await select(page, 'Mix');
    await expectSelected(page, 'Whole mix');
    await expect(status(page)).toContainText('0:00.0 – 0:16.0');
    await expectFrame(page, 0, SECONDS);
    // It cannot be taken out of itself.
    await expectUsable(page, 'Delete', false);
  });

  test('begins a beat later or earlier, and nothing else changes', async ({
    page,
  }) => {
    await openSong(page);
    await openSheet(page);
    await goToMix(page);
    await select(page, 'Section');
    await expectUsable(page, 'Section earlier', false);
    await tap(page, 'Section later');
    await expect(status(page)).toContainText('0:00.3 – 0:04.3 · 16 beats');
    await expectFrame(page, BEAT_S, PART_S + BEAT_S);
    await tap(page, 'Section earlier');
    await expect(status(page)).toContainText('0:00.0 – 0:04.0 · 16 beats');
    await expectFrame(page, 0, PART_S);
    expect(await isPlaying(page)).toBe(false);
    expect(await getAllClips(page)).toEqual([undefined, undefined]);

    // Off the beat, it goes by less.
    await tap(page, 'On beat');
    for (let i = 0; i < 3; i++) await tap(page, 'Section later');
    await expectFrame(page, 0.3, PART_S + 0.3);

    await select(page, 'Mix');
    await expect(button(page, 'Section later')).toHaveCount(0);
  });

  test('is removed from all tracks, and the song is shorter', async ({
    page,
  }) => {
    await openSong(page);
    await mute(page, 'track-1', true);
    await selectPart(page, 1);
    await tap(page, 'Delete');
    // Played from two beats before the cut, and then back at the end of what
    // is there now.
    await expect.poll(() => isPlaying(page)).toBe(true);
    await expect.poll(() => isPlaying(page)).toBe(false);
    await expect.poll(() => getEngineTime(page)).toBeCloseTo(2 * PART_S, 1);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(12, 1);

    // A muted track is part of the song.
    await mute(page, 'track-1', false);
    await expectOrder(page, [0, 2, 3]);
    await undo(page);
    await undo(page);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(SECONDS, 2);
    expect(await getAllClips(page)).toEqual([undefined, undefined]);
  });

  test('is pasted after itself, and once more by the next tap', async ({
    page,
  }) => {
    await openSong(page);
    await selectPart(page, 0);
    await expectUsable(page, 'Paste', false);
    await tap(page, 'Copy');
    await tap(page, 'Paste');
    await expect(status(page)).toContainText('0:04.0 – 0:08.0');
    await tap(page, 'Paste');
    await expect(status(page)).toContainText('0:08.0 – 0:12.0');
    await expectOrder(page, [0, 0, 0, 1, 2, 3]);

    // The same after a reload.
    const sound = await exportSound(page);
    await expect.poll(() => getStoredClipCount(page)).toBeGreaterThan(2);
    await page.reload();
    await waitForRibbons(page, 2);
    expectSame(sound, await exportSound(page), 0, 6 * PART_S);
  });

  test('is copied, deleted and pasted elsewhere', async ({ page }) => {
    await openSong(page);
    await selectPart(page, 0);
    await tap(page, 'Copy');
    await tap(page, 'Delete');
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(12, 1);
    await stopListening(page);
    // After the part that one goes to.
    await selectPart(page, 1);
    await tap(page, 'Paste');
    await expectOrder(page, [1, 2, 0, 3]);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(SECONDS, 1);

    // With all of it selected, it goes to where the beam is.
    await selectPart(page, 3);
    await tap(page, 'Copy');
    await select(page, 'Mix');
    await scrubTo(page, 0);
    await tap(page, 'Paste');
    await expectOrder(page, [3, 1, 2, 0, 3]);

    // It is not one of a track.
    await openSheet(page);
    const clips = await getAllClips(page);
    await tap(page, 'Paste');
    await expect(page.locator('[data-sonner-toast]')).toContainText(
      'the whole mix',
    );
    expect(await getAllClips(page)).toEqual(clips);
  });

  test('is cloned to right after or before it, and farther away', async ({
    page,
  }) => {
    await openSong(page);
    await selectPart(page, 1);
    await chooseMode(page, 'Clone');
    // Within itself there is no place for it.
    await slider(page, 'Clone').press('ArrowRight');
    await expect(status(page)).toContainText('0:08.0 – 0:12.0');
    await expectOrder(page, [0, 1, 1, 2, 3]);
    await undo(page);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(SECONDS, 2);

    await selectPart(page, 1);
    await slider(page, 'Clone').press('Home');
    await expect(status(page)).toContainText('0:00.0 – 0:04.0');
    await expectOrder(page, [1, 0, 1, 2, 3]);
  });

  test('fades out with the song, and does not without the fade', async ({
    page,
  }) => {
    await openSong(page);
    const before = await exportSound(page);
    await selectPart(page, 3);
    await fade(page, 'Fade out');
    await expect(slider(page, 'Fade out')).toHaveAttribute(
      'aria-valuetext',
      '4.0 s',
    );
    const faded = await exportSound(page);
    for (const midi of [LEAD[3], BASS[3]]) {
      for (const [at, level] of [
        [13, 0.75],
        [14, 0.5],
        [15, 0.25],
      ]) {
        const span: [number, number] = [at - 0.1, at + 0.1];
        const ratio =
          levelIn(faded, span, toHz(midi)) / levelIn(before, span, toHz(midi));
        expect(ratio).toBeCloseTo(level, 1);
      }
    }
    expectSame(before, faded, 0, 11.9);
    await fade(page, 'Fade out', false);
    expect(await getAllClips(page)).toEqual([undefined, undefined]);
    expectSame(before, await exportSound(page), 0, SECONDS);
  });

  test('says how much it changes, right above the finger', async ({ page }) => {
    await openSong(page);
    await selectPart(page, 1);
    const volume = slider(page, 'Volume');
    await holdThumb(page, volume);
    await moveThumb(page, volume, -6);
    const label = page.locator('[data-slot=slider-value]');
    await expect(label).toHaveText('−6 dB');
    const [above, thumb] = [
      (await label.boundingBox())!,
      (await volume.boundingBox())!,
    ];
    const gap = thumb.y - (above.y + above.height);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(40);
    const middle = above.x + above.width / 2;
    expect(Math.abs(middle - thumb.x - thumb.width / 2)).toBeLessThan(2);
    await page.mouse.up();
    await expect(label).toHaveCount(0);
  });

  test('is softer in all tracks, and goes a beat later', async ({ page }) => {
    await openSong(page);
    const before = await exportSound(page);
    await selectPart(page, 1);
    await tap(page, 'Softer');
    await expect(slider(page, 'Volume')).toHaveAttribute('aria-valuenow', '-3');
    const softer = await exportSound(page);
    for (const midis of [LEAD, BASS]) {
      const ratio = levelAt(softer, 1, midis[1]) / levelAt(before, 1, midis[1]);
      expect(ratio).toBeCloseTo(10 ** (-3 / 20), 1);
    }
    expectSame(before, softer, 0, PART_S - 0.05);
    expectSame(before, softer, 2 * PART_S + 0.05, SECONDS);

    await tap(page, 'Later');
    await expect(status(page)).toContainText('0:04.3 – 0:08.3');
    await expect(slider(page, 'Move')).toHaveAttribute(
      'aria-valuetext',
      '+1 beat',
    );
    const later = await exportSound(page);
    // What came after it now comes first, for a beat.
    const beat: [number, number] = [PART_S + 0.05, PART_S + BEAT_S - 0.05];
    expect(levelIn(later, beat, toHz(LEAD[2]))).toBeGreaterThan(0.1);
    expect(levelIn(later, beat, toHz(LEAD[1]))).toBeLessThan(0.02);
    await undo(page);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(SECONDS, 2);
    await undo(page);
    expect(await getAllClips(page)).toEqual([undefined, undefined]);
  });

  test('is cut exactly where asked to off the beat', async ({ page }) => {
    await openSong(page);
    await openSheet(page);
    await goToMix(page);
    await select(page, 'Section');
    await tap(page, 'On beat');
    await tap(page, 'Later');
    await expect.poll(() => isPlaying(page)).toBe(true);
    await expect.poll(() => isPlaying(page), { timeout: 15_000 }).toBe(false);
    await expect(status(page)).toContainText('4.0 s');
    await expectFrame(page, 0.02, PART_S + 0.02);
    // Back on it, it is a whole number of beats again.
    await tap(page, 'On beat');
    await expect(status(page)).toContainText('16 beats');
    await expectFrame(page, 0, PART_S);
  });
});

test.describe('a part of one track', () => {
  test('is pasted after itself in place of what is there, and all else stays', async ({
    page,
  }) => {
    await openSong(page);
    const before = await exportSound(page);
    await openSheet(page);
    await expectSelected(page, 'Note 1 of 4');
    await tap(page, 'Copy');
    await tap(page, 'Paste');
    await expectSelected(page, 'Note 2 of 4');
    const after = await exportSound(page);
    expect(getLoudest(after, 1, LEAD)).toBe(0);
    expect(getLoudest(after, 1, BASS)).toBe(1);
    expectSame(before, after, 0, PART_S - 0.02);
    expectSame(before, after, 2 * PART_S + 0.01, SECONDS);
    expect(getLargestStep(after)).toBeLessThan(1.5 * getLargestStep(before));
  });

  test('is pasted at the beam, also when it is gone itself', async ({
    page,
  }) => {
    await openSong(page);
    await openSheet(page);
    await tap(page, 'Copy');
    await tap(page, 'Delete');
    await stopListening(page);
    await scrubTo(page, 2 * PART_S + 0.1);
    await tap(page, 'Paste');
    await expect(status(page)).toContainText('C');
    const after = await exportSound(page);
    // A single note joins what is there.
    expect(levelAt(after, 0, LEAD[0])).toBeLessThan(0.001);
    expect(levelAt(after, 2, LEAD[0])).toBeGreaterThan(0.1);
    expect(levelAt(after, 2, LEAD[2])).toBeGreaterThan(0.1);
  });

  test('begins and ends at the beam, and earlier and later again', async ({
    page,
  }) => {
    await openSong(page);
    await openSheet(page);
    await select(page, 'Track');
    await scrubTo(page, PART_S + 0.05);
    await tap(page, 'Begin here');
    await stopListening(page);
    await scrubTo(page, 3 * PART_S);
    await tap(page, 'End here');
    await stopListening(page);
    const after = await exportSound(page);
    const heard = LEAD.map((midi, i) => levelAt(after, i, midi) > 0.1);
    expect(heard).toEqual([false, true, true, false]);
    BASS.forEach((midi, i) =>
      expect(levelAt(after, i, midi)).toBeGreaterThan(0.1),
    );
    await scrubTo(page, 0);
    await tap(page, 'Begin here');
    await stopListening(page);
    await scrubTo(page, SECONDS);
    await tap(page, 'End here');
    await expect.poll(() => getAllClips(page)).toEqual([undefined, undefined]);
  });
});

test('a tap does not seek, and the sheet changes nothing while it plays', async ({
  page,
}) => {
  await openSong(page);
  await openSheet(page);
  await goToMix(page);
  await scrubTo(page, 1);
  // It plays from there, wherever on the picture the finger is.
  await touchTap(page, 100);
  await expect.poll(() => isPlaying(page)).toBe(true);
  const begin = await getEngineTime(page);
  expect(begin).toBeGreaterThanOrEqual(0.995);
  expect(begin).toBeLessThan(1.5);

  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(1.2);
  const params = (await readStage(page)).params;
  const startedAt = Date.now();
  const time = await getEngineTime(page);
  await page.getByTitle('Close').click();
  await openSheet(page);
  expect(await isPlaying(page)).toBe(true);
  expect((await readStage(page)).params).toEqual(params);
  const passed = (Date.now() - startedAt) / 1000;
  expect(Math.abs((await getEngineTime(page)) - time - passed)).toBeLessThan(
    0.3,
  );
});

async function openSong(page: Page): Promise<void> {
  const makeTrack = (midis: number[]) =>
    makeWavFixture(
      midis.map((midi) => ({
        kind: 'note' as const,
        seconds: PART_S,
        midis: [midi],
        level: 0.3,
      })),
    );
  const track = {
    duration: SECONDS,
    tempo: { bpm: 60 / BEAT_S, confidence: 4 },
    // So few notes for so many beats would be taken for hits.
    unit: 'note' as const,
  };
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { ...track, file: makeTrack(BASS), instrument: 'bass' },
      { ...track, file: makeTrack(LEAD), instrument: 'vocals' },
    ],
  });
  for (const [i, midis] of [BASS, LEAD].entries()) {
    await seedAnalysis(page, `track-${i}`, {
      notes: midis.map((midi, part) => ({
        midi,
        start: part * PART_S,
        seconds: PART_S,
      })),
      beatSeconds: BEAT_S,
      seconds: SECONDS,
      firstBeat: -ONSET_LEAD_S,
    });
  }
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 2);
}

/** A section of all tracks. */
async function selectPart(page: Page, index: number): Promise<void> {
  if (!(await page.locator('.edit-sheet').isVisible())) await openSheet(page);
  await goToMix(page);
  await scrubTo(page, index * PART_S + 0.05);
  await select(page, 'Section');
  await expect(status(page)).toContainText('16 beats');
}

async function undo(page: Page): Promise<void> {
  if (!(await page.locator('.edit-sheet').isVisible())) await openSheet(page);
  await page.locator('.bottom-sheet').getByTitle('Undo').click();
}

/** In both tracks, at the same time. Closes the sheet. */
async function expectOrder(page: Page, parts: number[]): Promise<void> {
  await page.getByTitle('Close').click();
  const sound = await exportSound(page);
  const heard = (midis: number[]) =>
    parts.map((_, i) => getLoudest(sound, i, midis));
  expect(heard(LEAD)).toEqual(parts);
  expect(heard(BASS)).toEqual(parts);
}

function getLoudest(sound: Sound, part: number, midis: number[]): number {
  const levels = midis.map((midi) => levelAt(sound, part, midi));
  return levels.indexOf(Math.max(...levels));
}

/** All through the part, but for its edges. */
function levelAt(sound: Sound, part: number, midi: number): number {
  const start = part * PART_S;
  return levelIn(sound, [start + 0.1, start + PART_S - 0.1], toHz(midi));
}

async function expectFrame(
  page: Page,
  from: number,
  to: number,
): Promise<void> {
  await expect(async () => {
    const strip = (await page.locator('.overview-strip').boundingBox())!;
    const frame = (await page.locator('.overview-strip__frame').boundingBox())!;
    const toPx = (time: number) => (time / SECONDS) * strip.width;
    expect(Math.abs(frame.x - strip.x - toPx(from))).toBeLessThan(1);
    expect(Math.abs(frame.width - toPx(to - from))).toBeLessThan(1);
  }).toPass();
}

function getTotalTime(page: Page): Promise<number> {
  return page.evaluate(() => window.__mawimbi!.playback.totalTime);
}

async function getAllClips(page: Page) {
  return (await getTracks(page)).map(({ clips }) => clips);
}

function mute(page: Page, trackId: string, isMuted: boolean) {
  return page.evaluate(
    ({ trackId, isMuted }) =>
      window.__mawimbi!.project!.edit([
        ['SET_TRACK_MUTE_SOLO', { trackId, mute: isMuted, solo: false }],
      ]),
    { trackId, isMuted },
  );
}

function getStoredClipCount(page: Page): Promise<number> {
  return page.evaluate(async (id) => {
    const modulePath = '/src/features/storage/ProjectStorageService.ts';
    const storage: typeof import('../src/features/storage/ProjectStorageService') =
      await import(/* @vite-ignore */ modulePath);
    const project = await storage.loadProject(id);
    return project?.tracks[0].clips?.length ?? 0;
  }, PROJECT.id);
}
