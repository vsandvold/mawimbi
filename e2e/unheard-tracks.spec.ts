import { expect, makeWavFixture, test } from './fixtures';
import { seedProject } from './helpers/seedProject';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/**
 * A track that is muted, or that a solo silences, stops working after a while
 * (`AudioChannel.rest`). Nobody may notice when it is heard again.
 */

const PROJECT = { id: 'unheard', title: 'Unheard' };
const GUITAR = 'track-0';
const VOCALS = 'track-1';
const GUITAR_HZ = 440;
const VOCALS_HZ = 1000;
const FILE_S = 40;
const LOUD = 90;
const QUIET = 60;
const ABSENT = 0.0005;
const MAX_DB_OFF = 0.3;
/** A sample out of step takes a third off two of these together. */
const HIGH_HZ = 8000;

declare global {
  interface Window {
    __playingSources?: number;
  }
}

const tone = (frequencyHz: number) =>
  makeWavFixture([{ kind: 'tone', seconds: FILE_S, frequencyHz }]);

function setTrack(
  page: Page,
  trackId: string,
  mute: boolean,
  solo: boolean,
): Promise<unknown> {
  return page.evaluate(
    (payload) =>
      window.__mawimbi!.project!.edit([['SET_TRACK_MUTE_SOLO', payload]]),
    { trackId, mute, solo },
  );
}

function setVolume(page: Page, trackId: string, volume: number) {
  return page.evaluate(
    (payload) =>
      window.__mawimbi!.project!.edit([['SET_TRACK_VOLUME', payload]]),
    { trackId, volume },
  );
}

/** Once two measurements in a row are alike. */
async function getSteadyLevel(page: Page, frequencyHz: number) {
  let level = 0;
  await expect(async () => {
    const before = await getOutputLevel(page, frequencyHz);
    await page.waitForFunction(
      (from) => performance.now() - from > 250,
      await page.evaluate(() => performance.now()),
    );
    level = await getOutputLevel(page, frequencyHz);
    expect(level).toBeGreaterThan(ABSENT);
    expect(Math.abs(20 * Math.log10(level / before))).toBeLessThan(0.05);
  }).toPass();
  return level;
}

const getDbOff = (level: number, expected: number) =>
  Math.abs(20 * Math.log10(level / expected));

const expectPlayingSources = (page: Page, count: number) =>
  expect.poll(() => page.evaluate(() => window.__playingSources)).toBe(count);

async function playTracks(
  page: Page,
  tracks: Parameters<typeof seedProject>[1]['tracks'],
) {
  await listenToOutput(page);
  await page.addInitScript((seconds) => {
    window.__playingSources = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      // Tone has short ones of its own.
      if ((this.buffer?.duration ?? 0) >= seconds) {
        window.__playingSources!++;
        this.addEventListener('ended', () => window.__playingSources!--);
      }
      return start.apply(this, args);
    };
  }, FILE_S);
  await seedProject(page, { ...PROJECT, tracks });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, tracks.length);
  await page.getByTitle('Play').click();
}

test('a muted track stops, and comes back with what was changed meanwhile', async ({
  page,
}) => {
  const effects = { crush: 0, tone: 50, echo: 0, space: 30 };
  await playTracks(page, [
    { file: tone(GUITAR_HZ), volume: QUIET, effects },
    { file: tone(VOCALS_HZ), volume: LOUD },
  ]);
  const quiet = await getSteadyLevel(page, GUITAR_HZ);
  await setVolume(page, GUITAR, LOUD);
  const loud = await getSteadyLevel(page, GUITAR_HZ);
  expect(loud).toBeGreaterThan(1.5 * quiet);
  await expectPlayingSources(page, 2);

  await setTrack(page, GUITAR, true, false);
  await expectPlayingSources(page, 1);
  await expect.poll(() => getOutputLevel(page, GUITAR_HZ)).toBeLessThan(ABSENT);
  await setVolume(page, GUITAR, QUIET);
  await setTrack(page, GUITAR, false, false);

  await expectPlayingSources(page, 2);
  expect(getDbOff(await getSteadyLevel(page, GUITAR_HZ), quiet)).toBeLessThan(
    MAX_DB_OFF,
  );
});

test('a solo lets the others stop, and they come back in step', async ({
  page,
}) => {
  const file = tone(HIGH_HZ);
  await playTracks(page, [
    { file, volume: QUIET },
    { file, volume: QUIET },
  ]);
  const both = await getSteadyLevel(page, HIGH_HZ);

  await setTrack(page, VOCALS, false, true);
  await expectPlayingSources(page, 1);
  expect(getDbOff(await getSteadyLevel(page, HIGH_HZ), both / 2)).toBeLessThan(
    MAX_DB_OFF,
  );

  await setTrack(page, VOCALS, false, false);
  await expectPlayingSources(page, 2);
  expect(getDbOff(await getSteadyLevel(page, HIGH_HZ), both)).toBeLessThan(
    MAX_DB_OFF,
  );
});
