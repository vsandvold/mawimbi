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
  expectReachable,
  expectSame,
  expectSelected,
  exportSound,
  getLargestStep,
  getTracks,
  isPlaying,
  levelIn,
  openSheet,
  stopListening,
  type Sound,
  tap,
} from './helpers/editSheet';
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
const BEAT_S = 0.5;
/** Four parts of four beats: each has a tone of its own in both tracks. */
const PART_S = 4 * BEAT_S;
const LEAD = [72, 76, 79, 83];
const BASS = [45, 50, 52, 57];
const SECONDS = LEAD.length * PART_S;
const ONSET_LEAD_S = 0.013;

const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

test.use({ viewport: PHONE, hasTouch: true });

for (const screen of [PHONE, { width: 568, height: 320 }]) {
  test(`all controls are large enough for a finger, and in view, ${screen.width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize(screen);
    await openSong(page);
    await openSheet(page);
    await tap(page, 'Arrange');
    for (const width of ['Note', 'Phrase', 'Section', 'Track', 'Song']) {
      await tap(page, width);
      await expectReachable(page);
    }
    await tap(page, 'Copy to');
    await expectReachable(page);
  });
}

test.describe('a part of the whole song', () => {
  test('begins at the beam, and is made longer and shorter by beats', async ({
    page,
  }) => {
    await openSong(page);
    await openSheet(page);
    await tap(page, 'Song');
    await expectSelected(page, '0:00.0 – 0:04.0');
    await expectFrame(page, 0, 4);
    await tap(page, 'Half');
    await tap(page, '+ 1 beat');
    await expect(page.locator('.edit-sheet')).toContainText('5 beats');
    await tap(page, '− 1 beat');
    await page.getByTitle('Next beat').click();
    await expectSelected(page, '0:00.5 – 0:02.5');
    await expectFrame(page, 0.5, 2.5);
    await page.getByTitle('Previous beat').click();
    await expect(page.getByTitle('Previous beat')).toBeDisabled();

    // Not further than the song.
    for (let i = 0; i < 2; i++) await tap(page, 'Double');
    await expectSelected(page, '0:00.0 – 0:08.0');
    await tap(page, '− 1 beat');
    await expectSelected(page, '0:00.0 – 0:07.5');
  });

  test('is removed from all tracks, and the song is shorter', async ({
    page,
  }) => {
    await openSong(page);
    await mute(page, 'track-1', true);
    await selectPart(page, 1);
    await tap(page, 'Remove');
    // Played from two beats before the cut, and then back at it.
    await expect.poll(() => isPlaying(page)).toBe(true);
    await expect.poll(() => isPlaying(page)).toBe(false);
    await expect.poll(() => getEngineTime(page)).toBeCloseTo(PART_S, 1);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(6, 1);

    // A muted track is part of the song.
    await mute(page, 'track-1', false);
    await expectOrder(page, [0, 2, 3]);
    await undo(page);
    await undo(page);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(8, 2);
    expect(await getAllClips(page)).toEqual([undefined, undefined]);
  });

  test('is repeated, and once more by the next tap', async ({ page }) => {
    await openSong(page);
    await selectPart(page, 0);
    await tap(page, 'Repeat');
    await expectSelected(page, '0:02.0 – 0:04.0');
    await tap(page, 'Repeat');
    await expectSelected(page, '0:04.0 – 0:06.0');
    await expectOrder(page, [0, 0, 0, 1, 2, 3]);

    // The same after a reload.
    const sound = await exportSound(page);
    await expect.poll(() => getStoredClipCount(page)).toBeGreaterThan(2);
    await page.reload();
    await waitForRibbons(page, 2);
    expectSame(sound, await exportSound(page), 0, 12);
  });

  test('is moved and copied to where one goes', async ({ page }) => {
    await openSong(page);
    await selectPart(page, 0);
    await tap(page, 'Move to');
    await expect(button(page, 'Phrase')).toBeDisabled();
    await scrubTo(page, 3 * PART_S + 0.1);
    await expectSelected(page, 'To 0:06.0');
    await tap(page, 'Move here');
    await expectOrder(page, [1, 2, 0, 3]);
    await expect.poll(() => getTotalTime(page)).toBeCloseTo(8, 1);

    await openSheet(page);
    await selectPart(page, 3);
    await tap(page, 'Copy to');
    await scrubTo(page, 0);
    await tap(page, 'Copy here');
    await expectOrder(page, [3, 1, 2, 0, 3]);

    await openSheet(page);
    await tap(page, 'Song');
    await tap(page, 'Move to');
    await tap(page, 'Cancel');
    await expect(button(page, 'Remove')).toBeVisible();
    await expectOrder(page, [3, 1, 2, 0, 3]);
  });

  test('fades out with the song, and does not after another tap', async ({
    page,
  }) => {
    await openSong(page);
    const before = await exportSound(page);
    await selectPart(page, 3);
    await expect(button(page, 'Fade out')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await tap(page, 'Fade out');
    await expect(button(page, 'Fade out')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const faded = await exportSound(page);
    for (const midi of [LEAD[3], BASS[3]]) {
      for (const [at, level] of [
        [6.5, 0.75],
        [7, 0.5],
        [7.5, 0.25],
      ]) {
        const span: [number, number] = [at - 0.1, at + 0.1];
        const ratio =
          levelIn(faded, span, toHz(midi)) / levelIn(before, span, toHz(midi));
        expect(ratio).toBeCloseTo(level, 1);
      }
    }
    expectSame(before, faded, 0, 5.9);
    await tap(page, 'Fade out');
    await expect.poll(() => getAllClips(page)).toEqual([undefined, undefined]);
  });

  test('is cut exactly where asked to off the beat', async ({ page }) => {
    await openSong(page);
    await openSheet(page);
    await tap(page, 'Song');
    await scrubTo(page, 1.23);
    await tap(page, 'On beat');
    await expectSelected(page, '0:01.2 – 0:05.2');
    await page.getByTitle('Next moment').click();
    await expect.poll(() => getEngineTime(page)).toBeCloseTo(1.33, 2);
    await tap(page, '+ 0.1 s');
    await expect(page.locator('.edit-sheet')).toContainText('4.1 s');
  });
});

test.describe('a part of one track', () => {
  test('is repeated in place of what is there, and all else stays', async ({
    page,
  }) => {
    await openSong(page);
    const before = await exportSound(page);
    await openSheet(page);
    await expectSelected(page, 'Note 1 of 4');
    await tap(page, 'Arrange');
    await tap(page, 'Repeat');
    await expectSelected(page, 'Note 2 of 4');
    const after = await exportSound(page);
    expect(getLoudest(after, 1, LEAD)).toBe(0);
    expect(getLoudest(after, 1, BASS)).toBe(1);
    expectSame(before, after, 0, PART_S - 0.02);
    expectSame(before, after, 2 * PART_S + 0.01, SECONDS);
    expect(getLargestStep(after)).toBeLessThan(1.5 * getLargestStep(before));
  });

  test('is copied and moved to where one goes', async ({ page }) => {
    await openSong(page);
    await openSheet(page);
    await tap(page, 'Arrange');
    await tap(page, 'Move to');
    await scrubTo(page, 2 * PART_S + 0.1);
    await expectSelected(page, 'To 0:04.0');
    await tap(page, 'Move here');
    await expect(page.locator('.edit-sheet__detail')).toContainText('C');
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
    await tap(page, 'Track');
    await tap(page, 'Arrange');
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
  await tap(page, 'Song');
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
  const track = { duration: SECONDS, tempo: { bpm: 120, confidence: 4 } };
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

/** Four beats, all tracks. */
async function selectPart(page: Page, index: number): Promise<void> {
  if (!(await page.locator('.edit-sheet').isVisible())) await openSheet(page);
  await tap(page, 'Song');
  await scrubTo(page, index * PART_S + 0.05);
  const sheet = page.locator('.edit-sheet');
  for (let beats = 8; beats > 1; beats--) {
    if ((await sheet.innerText()).includes('4 beats')) return;
    await tap(page, '− 1 beat');
  }
  await expect(sheet).toContainText('4 beats');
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
    const modulePath = '/src/features/project/ProjectStorageService.ts';
    const storage: typeof import('../src/features/project/ProjectStorageService') =
      await import(/* @vite-ignore */ modulePath);
    const project = await storage.loadProject(id);
    return project?.tracks[0].clips?.length ?? 0;
  }, PROJECT.id);
}
