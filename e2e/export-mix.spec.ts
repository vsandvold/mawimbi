import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  type WavSegment,
} from './fixtures';
import {
  cut,
  getLevelAt,
  getOnsetTimes,
  getPeak,
  getRms,
} from './helpers/measureSound';
import { seedProject } from './helpers/seedProject';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { openEffects } from './helpers/editSheet';
import { expectTracks } from './helpers/stringMode';
import { catchWavDownload, type WavFile } from './helpers/wavFile';
import type { Page } from '@playwright/test';

/** The exported file holds what the app plays (spec 011, goal 8). */

const PROJECT = { id: 'export', title: 'Summer: take 2/3' };
const FILE_NAME = 'Summer take 2 3.wav';

const LOUD_HZ = 440;
const QUIET_HZ = 660;
const MUTED_HZ = 1000;
const LATE_START_S = 1.5;
const SECONDS = 20;

const MAX_DB_OFF = 0.5;
const MAX_START_OFF_S = 0.01;
/** The tones play at about 0.02 or more. */
const ABSENT = 0.0005;
/** The echo of the quiet tone has built up by then. */
const STEADY_FROM_S = 8;
const LEVEL_WINDOW_S = 0.2;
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

function exportFromMenu(page: Page) {
  return catchWavDownload(page, async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Export mix' }).click();
  });
}

/** The menu is behind the effects drawer while that is open. */
function exportFromBridge(page: Page) {
  return catchWavDownload(page, () =>
    page.evaluate(() => window.__mawimbi!.project!.exportMix()),
  );
}

function levelInFile({ channels, sampleRate }: WavFile, frequencyHz: number) {
  const window = cut(
    channels[0],
    sampleRate,
    STEADY_FROM_S,
    STEADY_FROM_S + LEVEL_WINDOW_S,
  );
  return getLevelAt(window, sampleRate, frequencyHz);
}

test('each track has the level that it plays at, also while the effects drawer is open', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { file: makeWavFixture(tone(LOUD_HZ)), volume: 95 },
      {
        file: makeWavFixture(tone(QUIET_HZ)),
        volume: 70,
        startTime: LATE_START_S,
        effects: { ...dry, tone: 60, echo: 50 },
      },
      { file: makeWavFixture(tone(MUTED_HZ)), mute: true },
    ],
  });
  await open(page, 3);

  const closed = await exportFromMenu(page);
  expect(closed.fileName).toBe(FILE_NAME);
  await expect(page.getByText(`Exported ${FILE_NAME}`)).toBeVisible();

  await page.evaluate(
    (time) => window.__mawimbi!.playback.seekTo(time),
    STEADY_FROM_S - LATE_START_S,
  );
  await page.getByTitle('Play').click();
  for (const frequencyHz of [LOUD_HZ, QUIET_HZ]) {
    await expect(async () => {
      const played = await getOutputLevel(page, frequencyHz);
      const off = db(levelInFile(closed.wav, frequencyHz) / played);
      expect(Math.abs(off)).toBeLessThan(MAX_DB_OFF);
    }).toPass({ timeout: LEVEL_TIMEOUT_MS });
  }
  expect(await getOutputLevel(page, MUTED_HZ)).toBeLessThan(ABSENT);
  await page.getByTitle('Pause').click();

  // Lifts the mute and dims the other tracks for as long as it is open.
  await openEffects(page);
  await expect(page.getByRole('slider', { name: 'Echo' })).toBeVisible();
  const opened = await exportFromBridge(page);

  for (const { wav } of [closed, opened]) {
    expect(wav.channels).toHaveLength(2);
    expect(levelInFile(wav, MUTED_HZ)).toBeLessThan(ABSENT);
    for (const frequencyHz of [LOUD_HZ, QUIET_HZ]) {
      const off = db(
        levelInFile(wav, frequencyHz) / levelInFile(closed.wav, frequencyHz),
      );
      expect(Math.abs(off)).toBeLessThan(0.01);
    }
  }
});

test('a track with a later start begins there, and soloing leaves out the others', async ({
  page,
}) => {
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { file: makeWavFixture(tone(LOUD_HZ, 1)) },
      {
        file: makeWavFixture(tone(QUIET_HZ, 1)),
        startTime: LATE_START_S,
        solo: true,
      },
    ],
  });
  await open(page, 2);

  const { wav } = await exportFromMenu(page);

  const [left] = wav.channels;
  const onsets = getOnsetTimes(left, wav.sampleRate);
  expect(onsets).toHaveLength(1);
  expect(Math.abs(onsets[0] - LATE_START_S)).toBeLessThan(MAX_START_OFF_S);
  expect(getLevelAt(left, wav.sampleRate, LOUD_HZ)).toBeLessThan(ABSENT);
  // Without effects, it ends with the last track.
  expect(left.length / wav.sampleRate).toBeCloseTo(LATE_START_S + 1, 3);
});

test('left and right stay apart', async ({ page }) => {
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeStereoWavFixture({
          left: tone(LOUD_HZ, 1),
          right: tone(QUIET_HZ, 1),
        }),
      },
    ],
  });
  await open(page, 1);

  const { wav } = await exportFromMenu(page);

  const [left, right] = wav.channels.map((side) =>
    [LOUD_HZ, QUIET_HZ].map((hz) => getLevelAt(side, wav.sampleRate, hz)),
  );
  expect(left[0]).toBeGreaterThan(0.1);
  expect(right[1]).toBeGreaterThan(0.1);
  expect(left[1]).toBeLessThan(ABSENT);
  expect(right[0]).toBeLessThan(ABSENT);
});

test('the echo and the reverb fade out before the file ends', async ({
  page,
}) => {
  const SOUND_S = 0.5;
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeWavFixture(tone(LOUD_HZ, SOUND_S)),
        effects: { ...dry, echo: 80, space: 50 },
      },
    ],
  });
  await open(page, 1);

  const { wav } = await exportFromMenu(page);

  const [left] = wav.channels;
  const seconds = left.length / wav.sampleRate;
  expect(seconds).toBeGreaterThan(SOUND_S + 1);
  expect(seconds).toBeLessThan(SOUND_S + 12);
  const sinceTheSound = cut(left, wav.sampleRate, SOUND_S + 0.1, SOUND_S + 0.6);
  expect(db(getRms(sinceTheSound) / getPeak(left))).toBeGreaterThan(-40);
  const end = cut(left, wav.sampleRate, seconds - 0.05, seconds);
  expect(db(getPeak(end) / getPeak(left))).toBeLessThan(-50);
});

test('a mix that is too loud is turned down, not clipped', async ({ page }) => {
  const file = makeWavFixture(tone(LOUD_HZ, 2));
  await seedProject(page, {
    ...PROJECT,
    tracks: Array.from({ length: 6 }, () => ({ file })),
  });
  await open(page, 6);

  const { wav } = await exportFromMenu(page);

  const [left] = wav.channels;
  expect(getPeak(left)).toBeGreaterThan(0.999);
  // A clipped sine has odd harmonics, and its average is nearer to its peak.
  expect(getRms(left) / getPeak(left)).toBeCloseTo(Math.SQRT1_2, 2);
  expect(getLevelAt(left, wav.sampleRate, 3 * LOUD_HZ)).toBeLessThan(ABSENT);
  await expect(page.getByText(/turned down by \d+\.\d dB/)).toBeVisible();
});

test('it waits for the pitch that was just set', async ({ page }) => {
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: makeWavFixture(tone(LOUD_HZ, 3)) }],
  });
  await open(page, 1);

  const { wav } = await catchWavDownload(page, () =>
    page.evaluate(() => {
      const { edit, exportMix } = window.__mawimbi!.project!;
      edit([['SET_TRACK_PITCH', { trackId: 'track-0', semitones: 12 }]]);
      return exportMix();
    }),
  );

  const middle = cut(wav.channels[0], wav.sampleRate, 1, 1 + LEVEL_WINDOW_S);
  expect(getLevelAt(middle, wav.sampleRate, 2 * LOUD_HZ)).toBeGreaterThan(0.1);
  expect(getLevelAt(middle, wav.sampleRate, LOUD_HZ)).toBeLessThan(0.002);
});

test('there is nothing to export when every track is muted', async ({
  page,
}) => {
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: makeWavFixture(tone(LOUD_HZ, 1)), mute: true }],
  });
  await open(page, 1);

  await page.getByRole('button', { name: 'More' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Export mix' }),
  ).toBeDisabled();
});
