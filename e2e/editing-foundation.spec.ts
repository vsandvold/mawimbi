import { expect, makeWavFixture, test, type WavSegment } from './fixtures';
import { cut, getLevelAt, getOnsetTimes } from './helpers/measureSound';
import { seedProject } from './helpers/seedProject';
import {
  listenToOutput,
  recordOutput,
  type Recording,
} from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import { catchWavDownload, type WavFile } from './helpers/wavFile';
import type { Page } from '@playwright/test';

/**
 * Phase 1 of the roadmap as a whole (spec 011): what an agent will do in
 * phase 2. The project is edited without touching a control.
 */

const PROJECT = { id: 'phase-1', title: 'Phase 1' };
const GUITAR = 'track-0';
const VOCALS = 'track-1';

const GUITAR_HZ = 440;
const VOCALS_HZ = 1000;
const SEMITONES = -2;
const SHIFTED_VOCALS_HZ = VOCALS_HZ * 2 ** (SEMITONES / 12);

/** At full volume the export would turn the mix down to fit. */
const GUITAR_VOLUME = 80;
const PLUCK_S = 0.1;
const ECHO_DELAY_S = 0.25;
const ECHO_COUNT = 3;
const FILE_S = 6;
/** The guitar has long gone quiet by then. */
const AFTER_THE_ECHOES_S = 4;
const COMPARED_S = 2;

const WINDOW_S = 0.06;
/** Into the pluck, past its attack. */
const WINDOW_OFFSET_S = 0.02;
const MAX_DB_OFF = 0.5;
const AUDIBLE = 0.01;
const ABSENT = 0.002;

const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
const guitar: WavSegment[] = [
  { kind: 'tone', seconds: PLUCK_S, frequencyHz: GUITAR_HZ },
  { kind: 'silence', seconds: FILE_S - PLUCK_S },
];
const vocals: WavSegment[] = [
  { kind: 'tone', seconds: FILE_S, frequencyHz: VOCALS_HZ },
];

/** The project without what the app finds out by itself, at its own time. */
async function getSettings(page: Page) {
  const project = await page.evaluate(() =>
    window.__mawimbi!.project!.getState(),
  );
  const tracks = project.tracks.map((track) => ({
    ...track,
    tempo: undefined,
    instrument: undefined,
  }));
  return { ...project, tracks };
}

async function exportMix(page: Page): Promise<Recording> {
  const { wav } = await catchWavDownload(page, () =>
    page.evaluate(() => window.__mawimbi!.project!.exportMix()),
  );
  return firstSide(wav);
}

/** The sides are alike here. */
const firstSide = ({ channels, sampleRate }: WavFile): Recording => ({
  samples: channels[0],
  sampleRate,
});

/** What is heard from the beginning of the song. */
async function recordFromStart(page: Page): Promise<Recording> {
  await page.evaluate(() => window.__mawimbi!.playback.seekTo(0));
  const stop = await recordOutput(page);
  await page.getByTitle('Play').click();
  await expect
    .poll(() => page.evaluate(() => window.__mawimbi!.playback.getEngineTime()))
    .toBeGreaterThan(COMPARED_S);
  const { samples, sampleRate } = await stop();
  await page.getByTitle('Pause').click();
  // Both tracks begin at 0, so the first sound is the start of the song.
  const [start] = getOnsetTimes(samples, sampleRate);
  return { samples: cut(samples, sampleRate, start, Infinity), sampleRate };
}

/** Levels of a frequency at the pluck and at each of its echoes. */
function levelsAt({ samples, sampleRate }: Recording, frequencyHz: number) {
  return Array.from({ length: 1 + ECHO_COUNT }, (_, i) => {
    const from = i * ECHO_DELAY_S + WINDOW_OFFSET_S;
    const part = cut(samples, sampleRate, from, from + WINDOW_S);
    return getLevelAt(part, sampleRate, frequencyHz);
  });
}

function expectSameLevels(
  played: Recording,
  exported: Recording,
  frequencyHz: number,
) {
  const inFile = levelsAt(exported, frequencyHz);
  levelsAt(played, frequencyHz).forEach((level, i) => {
    const dbOff = 20 * Math.log10(level / inFile[i]);
    expect(Math.abs(dbOff), `at echo ${i}`).toBeLessThan(MAX_DB_OFF);
  });
}

function expectUnedited(sound: Recording) {
  const [pluck, ...echoes] = levelsAt(sound, GUITAR_HZ);
  expect(pluck).toBeGreaterThan(AUDIBLE);
  expect(Math.max(...echoes)).toBeLessThan(ABSENT);
  expect(Math.min(...levelsAt(sound, VOCALS_HZ))).toBeGreaterThan(AUDIBLE);
}

function expectEdited(sound: Recording) {
  expect(Math.min(...levelsAt(sound, GUITAR_HZ))).toBeGreaterThan(AUDIBLE);
  expect(Math.min(...levelsAt(sound, SHIFTED_VOCALS_HZ))).toBeGreaterThan(
    AUDIBLE,
  );
}

test('echo and pitch in one edit are heard, exported, and undone in one step', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { file: makeWavFixture(guitar), volume: GUITAR_VOLUME, effects: dry },
      { file: makeWavFixture(vocals), effects: dry },
    ],
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);

  // The first press of play starts the output that is recorded later.
  await page.evaluate(
    (time) => window.__mawimbi!.playback.seekTo(time),
    AFTER_THE_ECHOES_S,
  );
  await page.getByTitle('Play').click();
  await page.getByTitle('Pause').click();

  const before = await getSettings(page);
  expectUnedited(await recordFromStart(page));

  const result = await page.evaluate(
    ([guitarId, vocalsId, semitones]) =>
      window.__mawimbi!.project!.edit([
        [
          'SET_TRACK_EFFECT',
          { trackId: guitarId, effectId: 'echo', amount: 100 },
        ],
        ['SET_TRACK_PITCH', { trackId: vocalsId, semitones }],
      ]),
    [GUITAR, VOCALS, SEMITONES] as const,
  );
  expect(result).toMatchObject({ ok: true });

  // Waits for the shifted sound, so that playing afterwards has it, too.
  const exported = await exportMix(page);
  const played = await recordFromStart(page);
  for (const sound of [exported, played]) expectEdited(sound);
  expectSameLevels(played, exported, GUITAR_HZ);
  expectSameLevels(played, exported, SHIFTED_VOCALS_HZ);

  await page.evaluate(() => window.__mawimbi!.project!.undo());

  expect(await getSettings(page)).toEqual(before);
  expectUnedited(await exportMix(page));
  expectUnedited(await recordFromStart(page));
});
