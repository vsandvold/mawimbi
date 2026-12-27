import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  uploadAudioFile,
  type WavSegment,
} from './fixtures';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevelBySide,
  getOutputWidth,
  listenToOutput,
} from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/** Each side of a stereo file is heard on its own side, at the right level. */

const LEFT_HZ = 440;
const RIGHT_HZ = 660;
const TONE_SECONDS = 20;
/**
 * What a tone measured on each side when every file played in mono. Uploads
 * are brought to an average level of 0.2, a peak of 0.283, and Web Audio
 * plays a mono sound in the middle at 0.71 of that on each side.
 */
const MONO_LEVEL = 0.2;
const MAX_DB_OFF = 0.2;
/** 40 dB below the tone that belongs on that side. */
const MAX_CROSSTALK = 0.002;
/** Holds the note at `LEFT_HZ`. */
const CHORD_MIDIS = [45, 52, 57, 61, 64, 69, 76, 81];
const AUDIBLE = 0.01;
const MAX_MONO_WIDTH = 0.001;
const MIN_SPACE_WIDTH = 0.1;

const tone = (frequencyHz: number): WavSegment[] => [
  { kind: 'tone', seconds: TONE_SECONDS, frequencyHz },
];

const dbFromMonoLevel = (level: number) => 20 * Math.log10(level / MONO_LEVEL);

async function uploadAndPlay(page: Page, filePath: string) {
  await listenToOutput(page);
  await page.goto('/project/stereo');
  await uploadAudioFile(page, filePath);
  await expectTracks(page, 1);
  await page.getByTitle('Play').click();
}

async function expectMonoLevel(
  page: Page,
  frequencyHz: number,
  side: 'left' | 'right',
) {
  await expect(async () => {
    const level = (await getOutputLevelBySide(page, frequencyHz))[side];
    expect(Math.abs(dbFromMonoLevel(level))).toBeLessThan(MAX_DB_OFF);
  }).toPass({ timeout: 10_000 });
}

test('each side of a stereo file comes out on its own side', async ({
  page,
}) => {
  await uploadAndPlay(
    page,
    makeStereoWavFixture({ left: tone(LEFT_HZ), right: tone(RIGHT_HZ) }),
  );

  await expectMonoLevel(page, LEFT_HZ, 'left');
  await expectMonoLevel(page, RIGHT_HZ, 'right');
  const leftTone = await getOutputLevelBySide(page, LEFT_HZ);
  const rightTone = await getOutputLevelBySide(page, RIGHT_HZ);
  expect(leftTone.right).toBeLessThan(MAX_CROSSTALK);
  expect(rightTone.left).toBeLessThan(MAX_CROSSTALK);
});

for (const [name, makeFile] of [
  ['a mono file', () => makeWavFixture(tone(LEFT_HZ))],
  [
    'a stereo file with equal sides',
    () => makeStereoWavFixture({ left: tone(LEFT_HZ), right: tone(LEFT_HZ) }),
  ],
] as const) {
  test(`${name} is as loud as it was in mono`, async ({ page }) => {
    await uploadAndPlay(page, makeFile());

    await expectMonoLevel(page, LEFT_HZ, 'left');
    await expectMonoLevel(page, LEFT_HZ, 'right');
  });
}

test('the reverb of a mono file is heard on both sides, not in the middle', async ({
  page,
}) => {
  const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
  // The reverb is random, so a single tone could land in the middle by chance.
  const file = makeWavFixture([
    { kind: 'note', seconds: TONE_SECONDS, midis: CHORD_MIDIS },
  ]);
  const measureWidth = async (space: number) => {
    await seedProject(page, {
      id: 'space',
      title: 'Space',
      tracks: [{ file, effects: { ...dry, space } }],
    });
    await page.goto('/project/space');
    await expectTracks(page, 1);
    await page.getByTitle('Play').click();
    await expect
      .poll(async () => (await getOutputLevelBySide(page, LEFT_HZ)).left)
      .toBeGreaterThan(AUDIBLE);
    return getOutputWidth(page);
  };

  await listenToOutput(page);
  expect(await measureWidth(0)).toBeLessThan(MAX_MONO_WIDTH);
  expect(await measureWidth(100)).toBeGreaterThan(MIN_SPACE_WIDTH);
});
