import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  uploadAudioFile,
  type WavSegment,
} from './fixtures';
import { getOutputLevelBySide, listenToOutput } from './helpers/soundOutput';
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
