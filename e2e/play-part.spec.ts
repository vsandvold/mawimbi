/**
 * With Edit or Effects open, Play is about the selected part: it begins at its
 * start and stops at its end, or repeats it.
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import {
  expectSelected,
  goToMix,
  isPlaying,
  openEffects,
  openSheet,
  readSelection,
  select,
  tap,
  waitForRest,
} from './helpers/editSheet';
import { getEngineTime } from './helpers/mawimbiBridge';
import { getLevelAt, getOnsetTimes } from './helpers/measureSound';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import { listenToOutput, recordOutput } from './helpers/soundOutput';
import {
  expectTracks,
  seekAndDraw,
  stepTrack,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'play-part', title: 'Play part' };
const BEAT_S = 0.5;
const PHRASE_BEATS = 4;
const PHRASE_S = PHRASE_BEATS * BEAT_S;
const PHRASES = 16;
/** Each phrase has a pitch of its own, so one hears which it is. */
const MIDIS = Array.from({ length: PHRASES }, (_, i) => 57 + i);
const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const PRECISION_S = 0.05;
/** Less than one hears as uneven. */
const MAX_OFF_S = 0.005;

test.describe.configure({ timeout: 60_000 });
test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await listenToOutput(page);
  await openSong(page);
});

test('Play begins at the start of the part, and stops at its end', async ({
  page,
}) => {
  await openSheet(page);
  await seekAndDraw(page, 5 * PHRASE_S + 1);
  await select(page, 'Phrase');
  await expectSelected(page, 'Phrase 6 of 16');
  const { start, end } = await readSelection(page);
  await page.getByTitle('Play', { exact: true }).click();
  expect(await getEngineTime(page)).toBeLessThan(end - 0.5);
  await expectSelected(page, 'Phrase 6 of 16');
  await expect.poll(() => isPlaying(page)).toBe(false);
  await waitForRest(page);
  expect(Math.abs((await getEngineTime(page)) - end)).toBeLessThan(PRECISION_S);
  await expectSelected(page, 'Phrase 6 of 16');
  expect(start).toBeCloseTo(5 * PHRASE_S, 1);
  // Once more, by the keyboard.
  await page.keyboard.press(' ');
  await expect.poll(() => isPlaying(page)).toBe(true);
  expect(await getEngineTime(page)).toBeLessThan(end - 0.5);
});

test('a phrase repeats in time, without a gap @webkit', async ({ page }) => {
  await openEffects(page);
  await seekAndDraw(page, 5 * PHRASE_S + 1);
  await select(page, 'Phrase');
  const loop = page.getByTitle('Loop');
  const getBackground = () =>
    loop.evaluate((element) => getComputedStyle(element).backgroundColor);
  const off = await getBackground();
  await loop.click();
  await expect.poll(getBackground).not.toBe(off);
  await page.getByTitle('Play', { exact: true }).click();
  const take = await recordOutput(page);
  await page.waitForTimeout(3.4 * PHRASE_S * 1000);
  const { samples, sampleRate } = await take();
  await expectSelected(page, 'Phrase 6 of 16');
  expect(await isPlaying(page)).toBe(true);

  const level = (phrase: number) =>
    getLevelAt(samples, sampleRate, toHz(MIDIS[phrase]));
  expect(level(5)).toBeGreaterThan(10 * level(6));
  const onsets = getOnsetTimes(samples, sampleRate);
  // One for each time, after the rest. The first can be cut off by the start.
  const gaps = onsets.slice(2).map((onset, i) => onset - onsets[i + 1]);
  expect(gaps.length).toBeGreaterThan(1);
  for (const gap of gaps) {
    expect(Math.abs(gap - PHRASE_S)).toBeLessThan(MAX_OFF_S);
  }
});

test('the loop goes on through edits, and to another track', async ({
  page,
}) => {
  await openSheet(page);
  await seekAndDraw(page, 5 * PHRASE_S + 1);
  await select(page, 'Phrase');
  await page.getByTitle('Loop').click();
  await page.getByTitle('Play', { exact: true }).click();
  await tap(page, 'Softer');
  await expectSelected(page, 'Phrase 6 of 16');
  expect(await isPlaying(page)).toBe(true);
  await expectLooping(page, 5 * PHRASE_S, 6 * PHRASE_S);

  await stepTrack(page, 'down');
  await expectSelected(page, 'Phrase 6 of 16');
  await expectLooping(page, 5 * PHRASE_S, 6 * PHRASE_S);

  // Without the drawer, the song goes on.
  await page.getByTitle('Close').click();
  await expect(page.getByTitle('Loop')).toBeHidden();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(6.3 * PHRASE_S);
  expect(await isPlaying(page)).toBe(true);
});

test('a section of the mix repeats, and all of it plays from the beam', async ({
  page,
}) => {
  await openSheet(page);
  await goToMix(page);
  await seekAndDraw(page, 9);
  await page.getByTitle('Play', { exact: true }).click();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(9.3);
  await page.getByTitle('Pause').click();
  await select(page, 'Section');
  const { start, end } = await readSelection(page);
  await page.getByTitle('Loop').click();
  await page.getByTitle('Play', { exact: true }).click();
  await expectLooping(page, start, end);
  // Off again, it stops at the end.
  await page.getByTitle('Loop').click();
  await expect.poll(() => isPlaying(page), { timeout: 15_000 }).toBe(false);
  await waitForRest(page);
  expect(Math.abs((await getEngineTime(page)) - end)).toBeLessThan(PRECISION_S);
});

/** Until it has gone back once. */
async function expectLooping(page: Page, start: number, end: number) {
  const times = await page.evaluate(
    (seconds) =>
      new Promise<number[]>((resolve) => {
        const { playback } = window.__mawimbi!;
        const times: number[] = [];
        const until = performance.now() + 1000 * seconds;
        const read = () => {
          times.push(playback.getHeardTime());
          if (performance.now() > until) resolve(times);
          else requestAnimationFrame(read);
        };
        read();
      }),
    end - start + 1,
  );
  expect(Math.min(...times)).toBeGreaterThan(start - PRECISION_S);
  expect(Math.max(...times)).toBeLessThan(end + PRECISION_S);
  const jumps = times.filter((time, i) => time < times[i - 1]);
  expect(jumps.length).toBeGreaterThan(0);
}

async function openSong(page: Page): Promise<void> {
  const file = makeWavFixture(
    MIDIS.flatMap((midi) => [
      ...Array.from({ length: PHRASE_BEATS - 1 }, () => ({
        kind: 'note' as const,
        seconds: BEAT_S,
        midis: [midi],
      })),
      { kind: 'silence' as const, seconds: BEAT_S },
    ]),
  );
  const seconds = PHRASES * PHRASE_S;
  await seedProject(page, {
    ...PROJECT,
    tracks: [0, 1].map(() => ({
      file,
      duration: seconds,
      instrument: 'guitar' as const,
      tempo: { bpm: 120, confidence: 4 },
    })),
  });
  for (const i of [0, 1]) {
    await seedAnalysis(page, `track-${i}`, {
      notes: MIDIS.flatMap((midi, phrase) =>
        Array.from({ length: PHRASE_BEATS - 1 }, (_, note) => ({
          midi,
          start: phrase * PHRASE_S + note * BEAT_S,
          seconds: BEAT_S,
        })),
      ),
      beatSeconds: BEAT_S,
      seconds,
    });
  }
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 2);
}
