/**
 * Effects on the whole mix, and on a part of a track (spec 014, goals 11 and
 * 12): what is played, what is exported and what is saved are the same.
 */
import type { Page } from '@playwright/test';
import type { Clip } from '../src/features/tracks/clips';
import {
  dismissFullscreenOverlay,
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  type WavSegment,
} from './fixtures';
import {
  expectReachableNow,
  expectSame,
  expectSelected,
  exportSound,
  getTracks,
  goToMix,
  isPlaying,
  levelIn,
  openSheet,
  select,
  type Sound,
} from './helpers/editSheet';
import { dragEffect, readEffect } from './helpers/effectSlider';
import { getEngineTime } from './helpers/mawimbiBridge';
import {
  cut,
  getLevelAt,
  getOnsetTimes,
  getPeak,
  getRms,
} from './helpers/measureSound';
import {
  openFreshPage,
  openProjectFile,
  saveProjectFile,
} from './helpers/projectFile';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevel,
  getOutputLevelBySide,
  listenToOutput,
  recordOutput,
} from './helpers/soundOutput';
import {
  expectTracks,
  expectTrackInFocus,
  scrubTo,
  waitForRibbons,
  stepTrack,
} from './helpers/stringMode';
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
  const exportedTail = getTailDb(mixDown(wav), wav.sampleRate);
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

/**
 * As `recordOutput` does. The two sides of a reverb are different noise, so
 * together they are 3 dB softer than one of them.
 */
function mixDown({ channels: [left, right] }: WavFile): Float32Array {
  return left.map((sample, i) => (sample + right[i]) / 2);
}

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
    await page.getByRole('button', { name: `Open ${title}` }).click();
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

/** Silence at first: a recording begins a moment after a press of Play. */
const LEAD_S = 1;
/** Three tones in a row, and a clip for each. The second has the effects. */
const [BEFORE_HZ, PART_HZ, AFTER_HZ] = [440, 1000, 660];
const PART_FROM_S = LEAD_S + 1;
const PART_TO_S = PART_FROM_S + 1;
const threeClips = (effects: Partial<typeof dry>): Clip[] => [
  { id: 'before', start: LEAD_S, offset: 0, length: 1 },
  { id: 'part', start: PART_FROM_S, offset: 1, length: 1, ...effects },
  { id: 'after', start: PART_TO_S, offset: 2, length: 3 },
];
const inARow = () =>
  makeWavFixture([
    ...tone(BEFORE_HZ, 1),
    ...tone(PART_HZ, 1),
    ...tone(AFTER_HZ, 3),
  ]);

const setClips = (page: Page, clips: Clip[]) =>
  page.evaluate(
    (clips) =>
      window.__mawimbi!.project!.edit([
        ['SET_TRACK_CLIPS', { trackId: 'track-0', clips }],
      ]),
    clips,
  );

/** From the beginning of the song, less the moment until it runs. */
async function recordFromStart(page: Page, until: number): Promise<Sound> {
  await play(page, 0);
  const takeRecording = await recordOutput(page);
  await expect
    .poll(() => getEngineTime(page), { timeout: LEVEL_TIMEOUT_MS })
    .toBeGreaterThan(until);
  const recording = await takeRecording();
  await page.getByTitle('Pause').click();
  return recording;
}

test('the echo of a part is heard after it, and its neighbours stay as they are', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: inARow(), volume: 85, clips: threeClips({}) }],
  });
  await open(page, 1);
  const plain = await exportSound(page);
  await setClips(page, threeClips({ echo: 60 }));
  const wet = await exportSound(page);

  const echoes: [number, number][] = [
    [PART_TO_S + 0.05, PART_TO_S + 0.2],
    [PART_TO_S + 0.55, PART_TO_S + 0.7],
  ];
  const [first, later] = echoes.map((time) => levelIn(wet, time, PART_HZ));
  expect(first).toBeGreaterThan(0.02);
  expect(later).toBeGreaterThan(0.001);
  expect(later).toBeLessThan(first / 2);
  expect(levelIn(plain, echoes[0], PART_HZ)).toBeLessThan(ABSENT);
  // Sample by sample as before, until the first echo, and once they are gone.
  expectSame(wet, plain, 0, PART_FROM_S);
  for (const time of echoes) {
    const change =
      levelIn(wet, time, AFTER_HZ) / levelIn(plain, time, AFTER_HZ);
    expect(Math.abs(db(change))).toBeLessThan(0.1);
  }

  const heard = await recordFromStart(page, PART_TO_S + 1.2);
  const [firstSound] = getOnsetTimes(heard.samples, heard.sampleRate);
  const start = firstSound - LEAD_S;
  for (const [hz, [from, to]] of [
    [BEFORE_HZ, [LEAD_S + 0.4, LEAD_S + 0.6]],
    [PART_HZ, [PART_TO_S - 0.2, PART_TO_S - 0.05]],
    [PART_HZ, echoes[0]],
    [AFTER_HZ, echoes[1]],
  ] as [number, [number, number]][]) {
    const played = levelIn(heard, [start + from, start + to], hz);
    const off = db(played / levelIn(wet, [from, to], hz));
    expect(Math.abs(off), `${hz} Hz at ${from}`).toBeLessThan(MAX_DB_OFF);
  }

  await page.evaluate(() => window.__mawimbi!.project!.undo());
  const undone = await exportSound(page);
  expectSame(undone, plain, 0, plain.samples.length / plain.sampleRate);
  await page.evaluate(() => window.__mawimbi!.project!.redo());
  await expect
    .poll(async () => (await getTracks(page))[0].clips?.[1].echo)
    .toBe(60);
  await open(page, 1);
  const reloaded = await exportSound(page);
  expect(reloaded.samples).toHaveLength(wet.samples.length);
  expectSame(reloaded, wet, 0, wet.samples.length / wet.sampleRate);
});

/** Where a sound of three clips is steady. */
const STEADY: [name: string, hz: number, time: [number, number]][] = [
  ['before', BEFORE_HZ, [LEAD_S + 0.4, LEAD_S + 0.6]],
  ['part', PART_HZ, [PART_FROM_S + 0.4, PART_FROM_S + 0.6]],
  ['after', AFTER_HZ, [PART_TO_S + 0.4, PART_TO_S + 0.6]],
];
/** What Crush adds to a tone. */
const OVERTONE_HZ = 3 * PART_HZ;
const IN_PART = STEADY[1][2];

async function expectHeardAs(page: Page, exported: Sound) {
  const heard = await recordFromStart(page, PART_TO_S + 1);
  const start = getOnsetTimes(heard.samples, heard.sampleRate)[0] - LEAD_S;
  for (const [name, hz, [from, to]] of [
    ...STEADY,
    ['overtone', OVERTONE_HZ, IN_PART] as (typeof STEADY)[number],
  ]) {
    const played = levelIn(heard, [start + from, start + to], hz);
    const off = db(played / levelIn(exported, [from, to], hz));
    expect(Math.abs(off), name).toBeLessThan(MAX_DB_OFF);
  }
}

test('crush and tone change the sound of the part only, as they do a track', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: inARow(), volume: 85, clips: threeClips({}) }],
  });
  await open(page, 1);
  const setTrackEffects = (effects: typeof dry) =>
    page.evaluate(
      (entries) =>
        window.__mawimbi!.project!.edit(
          entries.map(([effectId, amount]) => [
            'SET_TRACK_EFFECT',
            {
              trackId: 'track-0',
              effectId: effectId as keyof typeof dry,
              amount,
            },
          ]),
        ),
      Object.entries(effects),
    );
  const plain = await exportSound(page);
  const end = plain.samples.length / plain.sampleRate;

  const amounts = { crush: 90, tone: 60 };
  await setClips(page, threeClips({ crush: amounts.crush }));
  const crushed = await exportSound(page);
  expect(levelIn(plain, IN_PART, OVERTONE_HZ)).toBeLessThan(ABSENT);
  expect(levelIn(crushed, IN_PART, OVERTONE_HZ)).toBeGreaterThan(0.002);
  await setClips(page, threeClips(amounts));
  const both = await exportSound(page);
  const darker =
    levelIn(both, IN_PART, OVERTONE_HZ) /
    levelIn(crushed, IN_PART, OVERTONE_HZ);
  expect(db(darker)).toBeLessThan(-3);
  // Under a fade of 0.01 s, one plays on beneath the other.
  const FADED_S = 0.011;
  for (const sound of [crushed, both]) {
    expect(sound.samples).toHaveLength(plain.samples.length);
    expectSame(sound, plain, 0, PART_FROM_S);
    expectSame(sound, plain, PART_TO_S + FADED_S, end);
  }
  await expectHeardAs(page, both);

  // Sample by sample what the same amounts do to a whole track.
  await setClips(page, threeClips({}));
  await setTrackEffects({ ...dry, ...amounts });
  const track = await exportSound(page);
  expectSame(both, track, PART_FROM_S + FADED_S, PART_TO_S);
  await page.evaluate(() => window.__mawimbi!.project!.undo());
  await page.evaluate(() => window.__mawimbi!.project!.undo());
  expectSame(await exportSound(page), both, 0, end);

  await open(page, 1);
  expectSame(await exportSound(page), both, 0, end);
});

test('effects of the mix, a track and a part are all there together @webkit', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: inARow(), volume: 85, clips: threeClips({}) }],
  });
  await open(page, 1);
  const plain = await exportSound(page);
  await page.evaluate(
    (clips) =>
      window.__mawimbi!.project!.edit([
        ['SET_TRACK_CLIPS', { trackId: 'track-0', clips }],
        [
          'SET_TRACK_EFFECT',
          { trackId: 'track-0', effectId: 'echo', amount: 60 },
        ],
        ['SET_MIX_EFFECT', { effectId: 'tone', amount: 45 }],
      ]),
    threeClips({ crush: 90 }),
  );
  const all = await exportSound(page);

  // Of the part: only there. Its echo comes from the track, and the mix makes
  // everything darker.
  const [, , [from]] = STEADY[0];
  expect(levelIn(all, IN_PART, OVERTONE_HZ)).toBeGreaterThan(2 * ABSENT);
  expect(levelIn(all, [from, from + 0.2], 3 * BEFORE_HZ)).toBeLessThan(ABSENT);
  const echo: [number, number] = [PART_TO_S + 0.05, PART_TO_S + 0.2];
  expect(levelIn(plain, echo, PART_HZ)).toBeLessThan(ABSENT);
  expect(levelIn(all, echo, PART_HZ)).toBeGreaterThan(0.005);
  await page.evaluate(() =>
    window.__mawimbi!.project!.edit([
      ['SET_MIX_EFFECT', { effectId: 'tone', amount: 0 }],
    ]),
  );
  const brighter = await exportSound(page);
  const mixDb = db(
    levelIn(all, IN_PART, OVERTONE_HZ) /
      levelIn(brighter, IN_PART, OVERTONE_HZ),
  );
  expect(mixDb).toBeLessThan(-6);
  await page.evaluate(() => window.__mawimbi!.project!.undo());
  await expectHeardAs(page, all);
});

test('the space of a part follows the volume and the mute of its track', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Noise, which has all tones: see `CHORD_HZ`.
  const BURST_S = 0.5;
  const burst: Clip = {
    id: 'burst',
    start: LEAD_S,
    offset: 0,
    length: BURST_S,
  };
  const rest: Clip = { id: 'rest', start: 2, offset: 1, length: SECONDS - 1 };
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeWavFixture([
          { kind: 'burst', seconds: BURST_S },
          { kind: 'silence', seconds: SECONDS - BURST_S },
        ]),
        volume: 40,
        clips: [{ ...burst, space: 80 }, rest],
      },
    ],
  });
  await open(page, 1);
  const loud = await exportSound(page);
  const loudTail = getTailDb(loud.samples, loud.sampleRate);
  expect(loudTail).toBeGreaterThan(-45);
  await setClips(page, [burst, rest]);
  const plain = await exportSound(page);
  expect(getRms(cut(plain.samples, plain.sampleRate, 1.6, 2))).toBe(0);
  await page.evaluate(() => window.__mawimbi!.project!.undo());

  await page.evaluate(() =>
    window.__mawimbi!.project!.edit([
      ['SET_TRACK_VOLUME', { trackId: 'track-0', volume: 15 }],
    ]),
  );
  const { wav } = await exportMix(page);
  const quiet = { samples: wav.channels[0], sampleRate: wav.sampleRate };
  const softerDb = db(getPeak(quiet.samples) / getPeak(loud.samples));
  // Below full scale, where a file is cut off.
  expect(getPeak(loud.samples)).toBeLessThan(0.9);
  expect(softerDb).toBeLessThan(-3);
  // The reverb is as much quieter as the sound itself.
  const quietTail = getTailDb(quiet.samples, quiet.sampleRate);
  expect(Math.abs(quietTail - loudTail)).toBeLessThan(2);
  const heard = await recordFromStart(page, 2.2);
  const heardTail = getTailDb(heard.samples, heard.sampleRate);
  const exportedTail = getTailDb(mixDown(wav), wav.sampleRate);
  // Made of noise, and of other noise in each context.
  expect(Math.abs(heardTail - exportedTail)).toBeLessThan(1);

  await page.evaluate(() =>
    window.__mawimbi!.project!.edit([
      ['SET_TRACK_MUTE_SOLO', { trackId: 'track-0', mute: true, solo: false }],
    ]),
  );
  const muted = await recordFromStart(page, 2.2);
  // The reverb of the last time has not quite gone when it begins.
  const { samples, sampleRate } = muted;
  const seconds = samples.length / sampleRate;
  expect(getPeak(cut(samples, sampleRate, 0.5, seconds))).toBeLessThan(ABSENT);
});

test.describe('by the drawer', () => {
  const PHONE = { width: 360, height: 640 };
  test.use({ viewport: PHONE, hasTouch: true });

  const BEAT_S = 0.25;
  const SECTION_S = 16 * BEAT_S;
  const LEAD = [72, 76, 79];
  const BASS = [45, 50, 52];
  const SONG_S = LEAD.length * SECTION_S;
  const IN_SECTION_2_S = SECTION_S + 0.05;
  const ONSET_LEAD_S = 0.013;

  test('a section of the mix gets an echo on every track, as one step', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await openSong(page);
    const plain = await exportSound(page);
    await openSheet(page);
    await goToMix(page);
    await scrubTo(page, IN_SECTION_2_S);
    await select(page, 'Section');

    // What is selected stays, from one panel to the other.
    await page.getByTitle('Close').click();
    await page.getByTitle('Effects').click();
    await expectTrackInFocus(page, 'mix');
    await expectSelected(page, 'Section 2');
    for (const screen of [{ width: 568, height: 320 }, PHONE]) {
      await page.setViewportSize(screen);
      await expectReachableNow(page);
    }
    await dragEffect(page, 'Echo', 50);
    const echo = await readEffect(page, 'Echo');
    await hearToTheEnd(page);
    for (const { clips } of await getTracks(page)) {
      const withEcho = clips!.filter((clip) => clip.echo);
      expect(withEcho).toHaveLength(1);
      expect(withEcho[0].echo).toBe(echo);
      expect(withEcho[0].start).toBeCloseTo(SECTION_S, 1);
      expect(withEcho[0].length).toBeCloseTo(SECTION_S, 1);
    }

    // Rendered into the sound of each, also as one step.
    await dragEffect(page, 'Tone', 80);
    await hearToTheEnd(page);
    const tone = await readEffect(page, 'Tone');
    for (const { clips } of await getTracks(page)) {
      const darker = clips!.filter((clip) => clip.tone);
      expect(darker).toMatchObject([{ tone, echo }]);
    }
    const history = page.locator('.bottom-sheet__history');
    await history.getByTitle('Undo').click();
    await hearToTheEnd(page);
    for (const { clips } of await getTracks(page)) {
      expect(clips!.some((clip) => clip.tone)).toBe(false);
    }
    await expect.poll(() => readEffect(page, 'Tone')).toBe(0);

    await history.getByTitle('Undo').click();
    await hearToTheEnd(page);
    for (const { clips } of await getTracks(page)) {
      expect(clips?.some((clip) => clip.echo) ?? false).toBe(false);
    }
    await expect.poll(() => readEffect(page, 'Echo')).toBe(0);
    await history.getByTitle('Redo').click();
    await expect.poll(() => readEffect(page, 'Echo')).toBe(echo);
    await hearToTheEnd(page);

    // One track of the two, and less of it. The older one is the lower one.
    await stepTrack(page, 'down');
    await stepTrack(page, 'down');
    await select(page, 'Section');
    await dragEffect(page, 'Space', 40);
    await hearToTheEnd(page);
    await dragEffect(page, 'Crush', 60);
    await hearToTheEnd(page);
    const [bass, lead] = await getTracks(page);
    expect(bass.clips!.filter((clip) => clip.crush)).toHaveLength(1);
    expect(lead.clips!.some((clip) => clip.crush)).toBe(false);
    expect(bass.clips!.filter((clip) => clip.space)).toHaveLength(1);
    expect(lead.clips!.some((clip) => clip.space)).toBe(false);

    await page.getByTitle('Close').click();
    const wet = await exportSound(page);
    expectSame(wet, plain, 0, SECTION_S - 0.1);
    const file = await saveProjectFile(page);
    const other = await openFreshPage(browser);
    await openProjectFile(other, file);
    await expectTracks(other, 2);
    const opened = await exportSound(other);
    expect(opened.samples).toHaveLength(wet.samples.length);
    // The reverb is made of other noise each time, so not after the section.
    expectSame(opened, wet, 0, SECTION_S - 0.1);
    const echoes: [number, number] = [
      2 * SECTION_S + 0.05,
      2 * SECTION_S + 0.2,
    ];
    const leadHz = 440 * 2 ** ((LEAD[1] - 69) / 12);
    const level = levelIn(wet, echoes, leadHz);
    expect(level).toBeGreaterThan(0.005);
    expect(Math.abs(db(levelIn(opened, echoes, leadHz) / level))).toBeLessThan(
      0.5,
    );
    await other.context().close();
  });

  /** An edit is played. Then the beam goes back to what was selected. */
  async function hearToTheEnd(page: Page): Promise<void> {
    await expect.poll(() => isPlaying(page)).toBe(true);
    await expect
      .poll(() => isPlaying(page), { timeout: LEVEL_TIMEOUT_MS })
      .toBe(false);
  }

  async function openSong(page: Page): Promise<void> {
    const parts = [BASS, LEAD];
    await seedProject(page, {
      ...PROJECT,
      tracks: parts.map((midis, i) => ({
        file: makeWavFixture(
          midis.map((midi) => ({
            kind: 'note' as const,
            seconds: SECTION_S,
            midis: [midi],
            level: 0.3,
          })),
        ),
        duration: SONG_S,
        tempo: { bpm: 60 / BEAT_S, confidence: 4 },
        // So few notes for so many beats would be taken for hits.
        unit: 'note' as const,
        instrument: i === 0 ? 'bass' : 'vocals',
      })),
    });
    for (const [i, midis] of parts.entries()) {
      await seedAnalysis(page, `track-${i}`, {
        notes: midis.map((midi, section) => ({
          midi,
          start: section * SECTION_S,
          seconds: SECTION_S,
        })),
        beatSeconds: BEAT_S,
        seconds: SONG_S,
        firstBeat: -ONSET_LEAD_S,
      });
    }
    await open(page, 2);
    await dismissFullscreenOverlay(page);
    await waitForRibbons(page, 2);
  }
});
