/**
 * Effects on more than a track (spec 014, goals 11 and 12). So far those of the
 * whole mix: what is played, what is exported and what is saved are the same.
 */
import type { Page } from '@playwright/test';
import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  type WavSegment,
} from './fixtures';
import { getEngineTime } from './helpers/mawimbiBridge';
import {
  cut,
  getLevelAt,
  getOnsetTimes,
  getPeak,
  getRms,
} from './helpers/measureSound';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevel,
  getOutputLevelBySide,
  listenToOutput,
  recordOutput,
} from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import { catchWavDownload, type WavFile } from './helpers/wavFile';

const PROJECT = { id: 'mix-effects', title: 'Mix effects' };
const LOW_HZ = 440;
const HIGH_HZ = 3000;
/** A reverb is made of noise: what it does to a single tone is chance. */
const CHORD_HZ = [330, 440, 554, 659, 880, 1109, 1319, 1760];
const SECONDS = 40;
/** The echoes have built up by then. */
const STEADY_FROM_S = 10;
const LEVEL_WINDOW_S = 0.2;
const MAX_DB_OFF = 0.5;
const ABSENT = 0.0005;
const LEVEL_TIMEOUT_MS = 20_000;

const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
const tone = (frequencyHz: number, seconds = SECONDS): WavSegment[] => [
  { kind: 'tone', seconds, frequencyHz },
];
const db = (ratio: number) => 20 * Math.log10(ratio);

async function open(page: Page, trackCount: number) {
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, trackCount);
}

/** All in one undo step. */
function setMixEffects(page: Page, amounts: Partial<typeof dry>) {
  return page.evaluate(
    (entries) =>
      window.__mawimbi!.project!.edit(
        entries.map(([effectId, amount]) => [
          'SET_MIX_EFFECT',
          { effectId: effectId as keyof typeof dry, amount },
        ]),
      ),
    Object.entries(amounts),
  );
}

const exportMix = (page: Page) =>
  catchWavDownload(page, () =>
    page.evaluate(() => window.__mawimbi!.project!.exportMix()),
  );

const levelInFile = ({ channels, sampleRate }: WavFile, hz: number, side = 0) =>
  getLevelAt(
    cut(
      channels[side],
      sampleRate,
      STEADY_FROM_S,
      STEADY_FROM_S + LEVEL_WINDOW_S,
    ),
    sampleRate,
    hz,
  );

async function play(page: Page, from: number) {
  await page.evaluate((time) => window.__mawimbi!.playback.seekTo(time), from);
  await page.getByTitle('Play').click();
}

async function expectOutput(page: Page, levels: Map<number, number>) {
  for (const [hz, level] of levels) {
    await expect(async () => {
      const off = db((await getOutputLevel(page, hz)) / level);
      expect(Math.abs(off), `${hz} Hz`).toBeLessThan(MAX_DB_OFF);
    }).toPass({ timeout: LEVEL_TIMEOUT_MS });
  }
}

test('effects on the mix are heard, exported, undone and saved', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { file: makeWavFixture(tone(LOW_HZ)), volume: 90 },
      {
        file: makeWavFixture(tone(HIGH_HZ)),
        volume: 85,
        effects: { ...dry, echo: 40 },
      },
    ],
  });
  await open(page, 2);
  const exportLevels = async () => {
    const { wav } = await exportMix(page);
    return new Map([LOW_HZ, HIGH_HZ].map((hz) => [hz, levelInFile(wav, hz)]));
  };

  const plain = await exportLevels();
  await setMixEffects(page, { crush: 30, tone: 50, echo: 60 });
  const wet = await exportLevels();
  // Tone is of all tracks, and takes the high one away.
  expect(db(wet.get(HIGH_HZ)! / plain.get(HIGH_HZ)!)).toBeLessThan(-6);
  // The echoes of a steady tone add up.
  expect(Math.abs(db(wet.get(LOW_HZ)! / plain.get(LOW_HZ)!))).toBeGreaterThan(
    1,
  );

  await play(page, 0);
  await expectOutput(page, wet);
  await page.evaluate(() => window.__mawimbi!.project!.undo());
  await expectOutput(page, plain);
  await page.evaluate(() => window.__mawimbi!.project!.redo());
  await expectOutput(page, wet);
  await page.getByTitle('Pause').click();

  await open(page, 2);
  await play(page, 0);
  await expectOutput(page, wet);
  await page.getByTitle('Pause').click();
  const reloaded = await exportLevels();
  for (const [hz, level] of wet) {
    expect(Math.abs(db(reloaded.get(hz)! / level))).toBeLessThan(0.01);
  }
});

test('the echo and the space of the mix sound on after the last track', async ({
  page,
}) => {
  const START_S = 2;
  const END_S = START_S + 0.5;
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      ...CHORD_HZ.map((hz) => ({
        file: makeWavFixture(tone(hz, 0.5)),
        startTime: START_S,
        volume: 70,
      })),
      // Not in the export, but playback goes on for as long as it lasts.
      {
        file: makeWavFixture([{ kind: 'silence', seconds: SECONDS }]),
        mute: true,
      },
    ],
  });
  await open(page, CHORD_HZ.length + 1);
  const plain = (await exportMix(page)).wav;
  expect(plain.channels[0].length / plain.sampleRate).toBeCloseTo(END_S, 2);
  await setMixEffects(page, { echo: 60, space: 50 });
  const { wav } = await exportMix(page);

  const [left] = wav.channels;
  const seconds = left.length / wav.sampleRate;
  expect(seconds).toBeGreaterThan(END_S + 1);
  const exportedTail = getTailDb(left, wav.sampleRate);
  expect(exportedTail).toBeGreaterThan(-40);
  const end = cut(left, wav.sampleRate, seconds - 0.05, seconds);
  expect(db(getPeak(end) / getPeak(left))).toBeLessThan(-50);

  await play(page, 0);
  const takeRecording = await recordOutput(page);
  await expect
    .poll(() => getEngineTime(page), { timeout: LEVEL_TIMEOUT_MS })
    .toBeGreaterThan(END_S + 1);
  const { samples, sampleRate } = await takeRecording();
  const off = getTailDb(samples, sampleRate) - exportedTail;
  expect(Math.abs(off)).toBeLessThan(3);
});

/** How loud it still is after the only chord, against its peak. */
function getTailDb(samples: Float32Array, sampleRate: number): number {
  const [start] = getOnsetTimes(samples, sampleRate);
  const tail = cut(samples, sampleRate, start + 0.6, start + 1);
  return db(getRms(tail) / getPeak(samples));
}

test('left and right stay apart in the effects of the mix @webkit', async ({
  page,
}) => {
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeStereoWavFixture({
          left: tone(LOW_HZ),
          right: tone(HIGH_HZ),
        }),
      },
    ],
    mixEffects: { ...dry, tone: 10, echo: 40 },
  });
  await open(page, 1);
  const { wav } = await exportMix(page);
  expect(levelInFile(wav, LOW_HZ, 0)).toBeGreaterThan(0.02);
  expect(levelInFile(wav, HIGH_HZ, 1)).toBeGreaterThan(0.02);
  expect(levelInFile(wav, LOW_HZ, 1)).toBeLessThan(ABSENT);
  expect(levelInFile(wav, HIGH_HZ, 0)).toBeLessThan(ABSENT);

  await play(page, 0);
  await expect
    .poll(async () => (await getOutputLevelBySide(page, LOW_HZ)).left)
    .toBeGreaterThan(0.02);
  expect((await getOutputLevelBySide(page, LOW_HZ)).right).toBeLessThan(ABSENT);
});

test('the next project does not get the effects of the mix', async ({
  page,
}) => {
  await listenToOutput(page);
  const tracks = [{ file: makeWavFixture(tone(HIGH_HZ)) }];
  await seedProject(page, { id: 'plain', title: 'Plain', tracks });
  await seedProject(page, {
    ...PROJECT,
    tracks,
    mixEffects: { ...dry, tone: 80 },
  });
  const openFromHome = async (title: string) => {
    await page.getByText(title, { exact: true }).click();
    await expectTracks(page, 1);
    await page.getByTitle('Play').click();
  };

  // Only links inside the app keep the sound engine.
  await page.goto('/');
  await openFromHome(PROJECT.title);
  await expect(async () => {
    const level = await getOutputLevel(page, HIGH_HZ);
    expect(level).toBeGreaterThan(ABSENT);
    expect(level).toBeLessThan(0.01);
  }).toPass();
  await page.getByRole('link', { name: 'Back' }).click();
  await openFromHome('Plain');
  await expect
    .poll(() => getOutputLevel(page, HIGH_HZ), { timeout: LEVEL_TIMEOUT_MS })
    .toBeGreaterThan(0.05);
});
