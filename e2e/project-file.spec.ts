import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import path from 'path';
import {
  CLICK_120BPM_AUDIO,
  expect,
  FIXTURES_DIR,
  makeWavFixture,
  test,
  uploadAudioFile,
  type WavSegment,
} from './fixtures';
import { cut, getLevelAt, getOnsetTimes, getRms } from './helpers/measureSound';
import {
  chooseProjectFile,
  openFreshPage,
  openProjectFile,
  readStores,
  saveProjectFile,
} from './helpers/projectFile';
import {
  ensureAudioContextRunning,
  installAudioContextSpy,
  recordAudio,
} from './helpers/recording';
import { seedProject } from './helpers/seedProject';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import { catchWavDownload, type WavFile } from './helpers/wavFile';
import type { Locator, Page } from '@playwright/test';

/** A project as one file (spec 012, goals 10 to 13). */

test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--enable-unsafe-swiftshader',
    ],
  },
  permissions: ['microphone'],
});

const PROJECT = { id: 'original', title: 'Summer: take 2/3' };
const GUITAR_HZ = 440;
const VOCALS_HZ = 1000;
const SHIFTED_VOCALS_HZ = VOCALS_HZ * 2 ** (-2 / 12);
const MUTED_HZ = 1500;
const LATE_HZ = 660;
const LATE_START_S = 2.5;

const MAX_DB_OFF = 0.5;
const MAX_START_OFF_S = 0.01;
const AUDIBLE = 0.01;
const ABSENT = 0.002;
const LEVEL_WINDOW_S = 0.2;
/** At 120 BPM, 9 seconds have 18. Their echoes come on top. */
const MIN_CLICKS = 20;

const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
const tone = (frequencyHz: number, seconds: number): WavSegment[] => [
  { kind: 'tone', seconds, frequencyHz },
];
const plucks = (frequencyHz: number): WavSegment[] => [
  { kind: 'tone', seconds: 0.3, frequencyHz },
  { kind: 'silence', seconds: 3 },
  { kind: 'tone', seconds: 0.3, frequencyHz },
];

const exportMix = async (page: Page) =>
  (
    await catchWavDownload(page, () =>
      page.evaluate(() => window.__mawimbi!.project!.exportMix()),
    )
  ).wav;

/** What the user set and what the app found out, without the ids. */
const getProject = (page: Page) =>
  page.evaluate(() => {
    const { id, tracks, ...settings } = window.__mawimbi!.project!.getState();
    return {
      id,
      ids: tracks.map(({ trackId }) => trackId),
      settings,
      tracks: tracks.map((track) => ({ ...track, trackId: undefined })),
    };
  });

const levelAt = ({ channels, sampleRate }: WavFile, hz: number, from: number) =>
  getLevelAt(
    cut(channels[0], sampleRate, from, from + LEVEL_WINDOW_S),
    sampleRate,
    hz,
  );

const errors = (page: Page) =>
  page.locator('[data-sonner-toast][data-type="error"]');

test('a project sounds the same in a browser that has never seen it', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await installAudioContextSpy(page);
  await seedProject(page, {
    ...PROJECT,
    mixEffects: { ...dry, tone: 5 },
    tracks: [
      {
        file: makeWavFixture(plucks(GUITAR_HZ)),
        volume: 80,
        effects: { ...dry, crush: 20, tone: 40, echo: 50 },
        instrument: 'guitar',
      },
      {
        file: makeWavFixture(tone(VOCALS_HZ, 6)),
        volume: 70,
        pitchSemitones: -2,
      },
      { file: makeWavFixture(tone(MUTED_HZ, 6)), mute: true },
      {
        file: makeWavFixture(plucks(LATE_HZ)),
        volume: 85,
        startTime: LATE_START_S,
      },
      {
        file: CLICK_120BPM_AUDIO,
        volume: 60,
        effects: { ...dry, echo: 60 },
        echoSync: 'dottedEighth',
        // What the analysis finds as well. Waiting for it, behind five other
        // tracks, takes more than a minute on a slow machine.
        tempo: { bpm: 120, confidence: 3.5 },
      },
    ],
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 5);
  await ensureAudioContextRunning(page);
  await recordAudio(page, { expectedTrackCount: 6 });
  await expect(page.getByText('Recording stopped')).toBeVisible();
  await page.getByTitle('Recording').click();
  const before = await getProject(page);

  const original = await exportMix(page);
  const file = await saveProjectFile(page);
  await expect(page.getByText('Saved Summer take 2 3.mawimbi')).toBeVisible();

  const other = await openFreshPage(browser);
  await openProjectFile(other, file);
  // Six tracks are decoded at once here, which holds up a slow machine.
  await expectTracks(other, 6, { timeout: 30_000 });
  const after = await getProject(other);
  const copy = await exportMix(other);
  await expect(other.getByText('This browser cannot play')).toHaveCount(0);

  expect(after.settings).toEqual(before.settings);
  // Instrument and tempo may be found out again at any time.
  const settingsOf = ({ tracks }: typeof before) =>
    tracks.map((track) => ({
      ...track,
      tempo: undefined,
      instrument: undefined,
    }));
  expect(settingsOf(after)).toEqual(settingsOf(before));
  expect(after.id).not.toBe(before.id);
  expect(after.ids.filter((id) => before.ids.includes(id))).toEqual([]);

  const places: [name: string, hz: number, from: number][] = [
    ['guitar', GUITAR_HZ, 0.05],
    ['echo of the guitar', GUITAR_HZ, 0.55],
    ['shifted vocals', SHIFTED_VOCALS_HZ, 1.5],
    ['late track', LATE_HZ, LATE_START_S + 0.05],
  ];
  for (const [name, hz, from] of places) {
    const level = levelAt(original, hz, from);
    expect(level, name).toBeGreaterThan(AUDIBLE);
    const dbOff = 20 * Math.log10(levelAt(copy, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  for (const wav of [original, copy]) {
    expect(levelAt(wav, MUTED_HZ, 1.5)).toBeLessThan(ABSENT);
  }

  // From here on, only the clicks and their echoes are left.
  const [clicks, copiedClicks] = [original, copy].map(
    ({ channels, sampleRate }) => cut(channels[0], sampleRate, 7, 16),
  );
  const clicksDbOff = 20 * Math.log10(getRms(copiedClicks) / getRms(clicks));
  expect(Math.abs(clicksDbOff)).toBeLessThan(MAX_DB_OFF);
  const starts = getOnsetTimes(clicks, original.sampleRate);
  const copiedStarts = getOnsetTimes(copiedClicks, copy.sampleRate);
  expect(starts.length).toBeGreaterThan(MIN_CLICKS);
  // The echo follows the tempo: a dotted eighth, not the 0.25 s without one.
  expect(starts[1] - starts[0]).toBeCloseTo(0.375, 2);
  expect(copiedStarts).toHaveLength(starts.length);
  starts.forEach((start, i) =>
    expect(Math.abs(copiedStarts[i] - start)).toBeLessThan(MAX_START_OFF_S),
  );
  await other.context().close();
});

test('any ZIP program gets the uploaded files out', async ({ page }) => {
  const upload = makeWavFixture(tone(GUITAR_HZ, 1));
  await page.goto('/project/zip');
  await uploadAudioFile(page, upload);
  await expectTracks(page, 1);
  const file = await saveProjectFile(page);

  const unzipped = execFileSync('unzip', ['-p', file, 'audio/*'], {
    maxBuffer: 10_000_000,
  });
  expect(unzipped.equals(readFileSync(upload))).toBe(true);
});

test('a track that did not fit into the storage is in the file', async ({
  page,
  baseURL,
  browser,
}) => {
  await setQuota(page, baseURL!, 150_000);
  await page.goto('/project/full');
  await uploadAudioFile(page, makeWavFixture(tone(GUITAR_HZ, 5)));
  await expect(
    page.getByText('or save a project file from the "More" menu.'),
  ).toBeVisible();
  expect((await readStores(page)).audio).toEqual([]);
  const original = await exportMix(page);
  const file = await saveProjectFile(page);

  const other = await openFreshPage(browser);
  await openProjectFile(other, file);
  await expectTracks(other, 1);
  const copy = await exportMix(other);
  const level = levelAt(original, GUITAR_HZ, 2);
  expect(level).toBeGreaterThan(AUDIBLE);
  const dbOff = 20 * Math.log10(levelAt(copy, GUITAR_HZ, 2) / level);
  expect(Math.abs(dbOff)).toBeLessThan(MAX_DB_OFF);
  await other.context().close();
});

test('opened twice, it makes projects that do not depend on each other', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await listenToOutput(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: makeWavFixture(tone(GUITAR_HZ, 20)) }],
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 1);
  const file = await saveProjectFile(page);
  await openProjectFile(page, file);
  await openProjectFile(page, file);
  await page.goto('/');
  const projects = page.locator('.home__project-item');
  await expect(projects).toHaveCount(3);

  // The original is the oldest and so the last.
  await deleteFromList(page, projects.last());
  await expect(projects).toHaveCount(2);
  await deleteFromList(page, projects.first());
  await expect(projects).toHaveCount(1);

  await projects.first().click();
  await expectTracks(page, 1);
  await page.getByTitle('Play').click();
  await expect
    .poll(() => getOutputLevel(page, GUITAR_HZ), { timeout: 10_000 })
    .toBeGreaterThan(AUDIBLE);
});

test.describe('A file that cannot be opened changes nothing', () => {
  const AUDIO_SECONDS = 5;
  const NAME = 'broken.mawimbi';

  const asFile = (buffer: Buffer) => ({
    name: NAME,
    mimeType: '',
    buffer,
  });

  /** A project file of two tracks, saved in this browser. */
  async function saveOriginal(page: Page): Promise<Buffer> {
    const file = makeWavFixture(tone(GUITAR_HZ, AUDIO_SECONDS));
    await seedProject(page, { ...PROJECT, tracks: [{ file }, { file }] });
    await page.goto(`/project/${PROJECT.id}`);
    await expectTracks(page, 2);
    return readFileSync(await saveProjectFile(page));
  }

  for (const [name, breakFile, reason] of [
    [
      'the sound of the last track is damaged',
      (file: Buffer) => {
        // Past the first track, which is read and written before it.
        const inTheSecond = Math.round(file.length * 0.75);
        file[inTheSecond] ^= 1;
        return file;
      },
      'This file is damaged.',
    ],
    [
      'it was cut off',
      (file: Buffer) => file.subarray(0, file.length / 2),
      'This file is damaged.',
    ],
    [
      'it is something else',
      () => readFileSync(CLICK_120BPM_AUDIO),
      'This is not a Mawimbi project file.',
    ],
  ] as const) {
    test(`when ${name}`, async ({ page }) => {
      const file = await saveOriginal(page);
      const before = await readStores(page);
      expect(before.audio).toHaveLength(2);

      await chooseProjectFile(page, asFile(breakFile(file)));
      await expect(errors(page)).toContainText(
        `Could not open ${NAME}. ${reason}`,
      );
      expect(await readStores(page)).toEqual(before);
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test('when it is too big for the storage', async ({
    page,
    browser,
    baseURL,
  }) => {
    const file = await saveOriginal(page);
    const other = await openFreshPage(browser);
    // Enough for one of the two tracks.
    await setQuota(other, baseURL!, file.length * 0.75);

    await chooseProjectFile(other, asFile(file));
    await expect(errors(other)).toContainText(
      'There is not enough storage. Delete a project and try again.',
    );
    expect(await readStores(other)).toEqual({ titles: [], audio: [] });
    await other.context().close();
  });
});

/**
 * Files that people have saved must open in every later version (spec 012,
 * goal 13). Do not change this file or this test. Only add to them.
 */
test('a file of version 1 opens and sounds as it did', async ({ page }) => {
  await openProjectFile(page, path.join(FIXTURES_DIR, 'project-v1.mawimbi'));
  await expectTracks(page, 4);

  const { settings, tracks } = await getProject(page);
  expect(settings).toEqual({
    title: 'Version 1',
    nextColorId: 4,
    nextIndex: 4,
  });
  expect(tracks).toMatchObject([
    {
      fileName: 'guitar.wav',
      color: { r: 77, g: 238, b: 234 },
      index: 0,
      startTime: 0,
      volume: 80,
      effects: { crush: 0, tone: 40, echo: 50, space: 0 },
    },
    { fileName: 'vocals.wav', index: 1, volume: 70, pitchSemitones: -2 },
    { fileName: 'late.wav', index: 2, volume: 85, startTime: 1.5 },
    {
      fileName: 'muted.wav',
      index: 3,
      volume: 100,
      mute: true,
      solo: false,
      echoSync: 'dottedEighth',
      effects: { crush: 10, tone: 20, echo: 30, space: 40 },
    },
  ]);

  const mix = await exportMix(page);
  const levels = {
    guitar: levelAt(mix, GUITAR_HZ, 0.05),
    'echo of the guitar': levelAt(mix, GUITAR_HZ, 0.55),
    vocals: levelAt(mix, SHIFTED_VOCALS_HZ, 1),
    late: levelAt(mix, LATE_HZ, 1.55),
  };
  const recorded = {
    guitar: 0.2931,
    'echo of the guitar': 0.0425,
    vocals: 0.0855,
    late: 0.1381,
  };
  for (const [name, level] of Object.entries(recorded)) {
    const dbOff = 20 * Math.log10(levels[name as keyof typeof levels] / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  expect(levelAt(mix, MUTED_HZ, 1)).toBeLessThan(ABSENT);
  // Silent until the late track begins.
  expect(levelAt(mix, LATE_HZ, 1.25)).toBeLessThan(ABSENT);
});

/** As above: files with clips have version 2 (spec 013, goal 13). */
test('a file of version 2 opens and sounds as it did', async ({ page }) => {
  await openProjectFile(page, path.join(FIXTURES_DIR, 'project-v2.mawimbi'));
  await expectTracks(page, 4);

  const { settings, tracks } = await getProject(page);
  expect(settings.title).toBe('Version 2');
  expect(tracks).toMatchObject([
    {
      fileName: 'guitar.wav',
      duration: 2,
      clips: [
        { id: 'chorus', start: 0, offset: 1.2, length: 0.5 },
        {
          id: 'verse',
          start: 1,
          offset: 0.1,
          length: 0.8,
          fadeIn: 0.4,
          fadeOut: 0.2,
          gainDb: -6,
        },
        { id: 'end', start: 1.7, offset: 1.5, length: 0.5, gainDb: 3 },
      ],
    },
    {
      fileName: 'vocals.wav',
      pitchSemitones: -2,
      clips: [{ id: 'late', start: 0.5, offset: 0.5, length: 0.4 }],
    },
    { fileName: 'removed.wav', clips: [] },
    { fileName: 'uncut.wav', startTime: 2.5 },
  ]);
  expect(tracks[3].clips).toBeUndefined();

  const mix = await exportMix(page);
  const recorded: [name: string, hz: number, from: number, level: number][] = [
    ['chorus', 660, 0.1, 0.1143],
    ['fade of the verse', 440, 1.05, 0.0209],
    ['verse', 440, 1.45, 0.0725],
    ['end', 660, 1.95, 0.2219],
    ['echo of the end', 660, 2.25, 0.0854],
    ['vocals', SHIFTED_VOCALS_HZ, 0.6, 0.0855],
    ['uncut', 880, 2.6, 0.1381],
  ];
  for (const [name, hz, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  expect(levelAt(mix, SHIFTED_VOCALS_HZ, 0.2)).toBeLessThan(ABSENT);
  expect(levelAt(mix, SHIFTED_VOCALS_HZ, 1.1)).toBeLessThan(ABSENT);
  expect(levelAt(mix, MUTED_HZ, 0.5)).toBeLessThan(ABSENT);
});

/** As above: files with notes at another pitch or length have version 3. */
test('a file of version 3 opens and sounds as it did', async ({ page }) => {
  await openProjectFile(page, path.join(FIXTURES_DIR, 'project-v3.mawimbi'));
  await expectTracks(page, 4);

  const { settings, tracks } = await getProject(page);
  expect(settings.title).toBe('Version 3');
  expect(tracks).toMatchObject([
    {
      clips: [
        { id: 'higher', start: 0, offset: 0.1, length: 0.6, semitones: 3 },
        { id: 'held', start: 1, offset: 1.2, length: 0.5, stretch: 1.6 },
        {
          id: 'both',
          start: 2,
          offset: 0.2,
          length: 0.5,
          gainDb: -6,
          semitones: -5,
          stretch: 0.5,
        },
      ],
    },
    { pitchSemitones: -2, clips: [{ id: 'back', semitones: 2 }] },
    { clips: [] },
    { startTime: 2.5 },
  ]);

  const mix = await exportMix(page);
  const recorded: [name: string, hz: number, from: number, level: number][] = [
    ['higher', GUITAR_HZ * 2 ** (3 / 12), 0.2, 0.1424],
    ['held', 660, 1.1, 0.113],
    ['held until its end', 660, 1.55, 0.1572],
    ['both', GUITAR_HZ * 2 ** (-5 / 12), 2.02, 0.0543],
    ['back at the original pitch', VOCALS_HZ, 3.1, 0.0884],
  ];
  for (const [name, hz, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  expect(levelAt(mix, GUITAR_HZ, 0.2)).toBeLessThan(ABSENT);
  expect(levelAt(mix, SHIFTED_VOCALS_HZ, 3.1)).toBeLessThan(ABSENT);
});

/** As above: files with effects on the whole mix have version 4. */
test('a file of version 4 opens and sounds as it did', async ({ page }) => {
  await openProjectFile(page, path.join(FIXTURES_DIR, 'project-v4.mawimbi'));
  await expectTracks(page, 3);

  const { settings, tracks } = await getProject(page);
  expect(settings).toMatchObject({
    title: 'Version 4',
    mixEffects: { crush: 20, tone: 45, echo: 50, space: 0 },
  });
  expect(tracks).toMatchObject([
    { fileName: 'guitar.wav', effects: { echo: 30 } },
    { fileName: 'cymbal.wav', startTime: 1.5 },
    { fileName: 'vocals.wav', clips: [{ start: 3, semitones: 3 }] },
  ]);

  const mix = await exportMix(page);
  const higherHz = VOCALS_HZ * 2 ** (3 / 12);
  const recorded: [name: string, hz: number, from: number, level: number][] = [
    ['guitar', GUITAR_HZ, 0.05, 0.1775],
    ['echoes of the guitar', GUITAR_HZ, 0.8, 0.0424],
    ['cymbal', 3000, 1.55, 0.0846],
    ['vocals', higherHz, 3.05, 0.1589],
    ['echo of the mix after its end', higherHz, 3.7, 0.0844],
  ];
  for (const [name, hz, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
});

/** The same version, where parts of a track have echo and space of their own. */
test('a file with effects on parts opens and sounds as it did', async ({
  page,
}) => {
  const file = path.join(FIXTURES_DIR, 'project-v4-parts.mawimbi');
  await openProjectFile(page, file);
  await expectTracks(page, 2);

  const { settings, tracks } = await getProject(page);
  expect(settings.title).toBe('Version 4, parts');
  expect(tracks).toMatchObject([
    { fileName: 'guitar.wav', clips: [{ id: 'dry' }, { start: 1, echo: 60 }] },
    { fileName: 'vocals.wav', clips: [{ start: 2, space: 50 }] },
  ]);
  expect(tracks[0].clips![0]).not.toHaveProperty('echo');

  const mix = await exportMix(page);
  const recorded: [name: string, from: number, level: number][] = [
    ['without echo', 0.05, 0.1203],
    ['with echo', 1.05, 0.1203],
    ['first echo', 1.32, 0.0546],
    ['second echo', 1.6, 0.0245],
  ];
  for (const [name, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, GUITAR_HZ, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  expect(levelAt(mix, GUITAR_HZ, 0.6)).toBeLessThan(ABSENT);
  // A reverb is made of noise, so how loud one tone is in it is chance.
  const afterVocals = cut(mix.channels[0], mix.sampleRate, 2.45, 2.65);
  expect(getRms(afterVocals)).toBeGreaterThan(AUDIBLE / 2);
});

/** The same version, where parts have Crush and Tone of their own. */
test('a file with crush and tone on parts opens and sounds as it did', async ({
  page,
}) => {
  const file = path.join(FIXTURES_DIR, 'project-v4-crush-tone.mawimbi');
  await openProjectFile(page, file);
  await expectTracks(page, 2);

  const { settings, tracks } = await getProject(page);
  expect(settings.title).toBe('Version 4, crush and tone');
  expect(tracks).toMatchObject([
    {
      fileName: 'guitar.wav',
      clips: [{ id: 'dry' }, { start: 1, crush: 90 }, { start: 2, tone: 80 }],
    },
    { fileName: 'vocals.wav', clips: [{ semitones: 12, tone: 60 }] },
  ]);

  const mix = await exportMix(page);
  const recorded: [name: string, hz: number, from: number, level: number][] = [
    ['dry', 1000, 0.4, 0.1381],
    ['crushed', 1000, 1.4, 0.1873],
    ['overtone of the crushed', 3000, 1.4, 0.0032],
    ['dark', 1000, 2.4, 0.0318],
    ['higher and darker', 3000, 3.9, 0.0167],
  ];
  for (const [name, hz, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
  expect(levelAt(mix, 3000, 0.4)).toBeLessThan(ABSENT / 4);
});

/** As above: files with fades as curves have version 5. */
test('a file of version 5 opens and sounds as it did', async ({ page }) => {
  await openProjectFile(page, path.join(FIXTURES_DIR, 'project-v5.mawimbi'));
  await expectTracks(page, 2);

  const { settings, tracks } = await getProject(page);
  expect(settings).toMatchObject({
    title: 'Version 5',
    mixEffects: { echo: 40 },
    mixCurves: { volume: [{ start: 3, end: 4, from: 1, to: 0 }] },
  });
  expect(tracks).toMatchObject([
    {
      fileName: 'guitar.wav',
      curves: { volume: [{ start: 0, end: 2, from: 0, to: 1 }] },
    },
    {
      fileName: 'vocals.wav',
      curves: { partVolume: [{ start: 1, end: 2, from: 1, to: 0.25 }] },
    },
  ]);

  const mix = await exportMix(page);
  const recorded: [name: string, hz: number, from: number, level: number][] = [
    ['guitar, getting louder', GUITAR_HZ, 0.4, 0.0555],
    ['louder still', GUITAR_HZ, 0.9, 0.1169],
    ['guitar at full level', GUITAR_HZ, 2.4, 0.2456],
    ['the mix, getting softer', GUITAR_HZ, 3.4, 0.1226],
    ['softer still', GUITAR_HZ, 3.75, 0.0368],
    ['vocals', VOCALS_HZ, 0.4, 0.3449],
    ['the end of the phrase', VOCALS_HZ, 1.75, 0.2185],
    ['echoes of the phrase', VOCALS_HZ, 2.05, 0.108],
  ];
  for (const [name, hz, from, level] of recorded) {
    const dbOff = 20 * Math.log10(levelAt(mix, hz, from) / level);
    expect(Math.abs(dbOff), name).toBeLessThan(MAX_DB_OFF);
  }
});

async function deleteFromList(page: Page, project: Locator) {
  await project.getByTitle('Delete project').click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  // It fades out, and would catch the next click.
  await expect(dialog).toHaveCount(0);
}

/** Before the page is opened: see `storage.spec.ts`. */
async function setQuota(page: Page, baseURL: string, quotaSize: number) {
  const client = await page.context().newCDPSession(page);
  await client.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(baseURL).origin,
    quotaSize: Math.round(quotaSize),
  });
}
