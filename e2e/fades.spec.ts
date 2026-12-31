/**
 * Fades as changes of volume over time (spec 015): what is heard live, what is
 * exported and what is drawn.
 */
import type { Page } from '@playwright/test';
import type { Curves, Ramp } from '../src/features/tracks/curves';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import {
  chooseMode,
  exportSound,
  expectSame,
  fade,
  getLargestStep,
  goToMix,
  levelIn,
  openSheet,
  select,
  slider,
  type Sound,
} from './helpers/editSheet';
import { getRms, cut, traceLevel } from './helpers/measureSound';
import {
  openFreshPage,
  openProjectFile,
  saveProjectFile,
} from './helpers/projectFile';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevel,
  listenToOutput,
  recordOutput,
} from './helpers/soundOutput';
import {
  beamX,
  countLit,
  expectNotEmpty,
  expectTracks,
  pictureAt,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'fades', title: 'Fades' };
const LOW_HZ = 440;
const HIGH_HZ = 3000;
const SECONDS = 8;
const FADE = { start: 4, end: 8 };
const HALF = (FADE.start + FADE.end) / 2;
const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
/** 0.1 %: -60 dB */
const SILENT = 0.001;
const MAX_DB_OFF = 0.5;
/** Two tones of 0.2 at 3000 and 440 Hz, and a little more. */
const MAX_STEP = 0.15;
const LOOPED_MS = 3500;

const db = (ratio: number) => 20 * Math.log10(ratio);
const ramp = (values: Omit<Ramp, 'id'>): Ramp => ({ id: 'fade', ...values });
const FADE_OUT = ramp({ ...FADE, from: 1, to: 0 });
const levelOfFade = (time: number) =>
  Math.min(1, (FADE.end - time) / (FADE.end - FADE.start));

test.describe.configure({ timeout: 90_000 });

test('the mix fades with its echo, and is silent at the end', async ({
  page,
}) => {
  await openTones(page, { mixEffects: { ...dry, echo: 60 } });
  const plain = await exportSound(page);
  await setMixCurves(page, { volume: [FADE_OUT] });
  const faded = await exportSound(page);

  expectSame(plain, faded, 0, FADE.start - 0.05);
  for (const hz of [LOW_HZ, HIGH_HZ]) {
    for (let time = 4.25; time < 7.9; time += 0.25) {
      const span: [number, number] = [time - 0.05, time + 0.05];
      const ratio = levelIn(faded, span, hz) / levelIn(plain, span, hz);
      const off = Math.abs(db(ratio / levelOfFade(time)));
      expect(off, `${hz} Hz at ${time}`).toBeLessThan(MAX_DB_OFF);
    }
  }
  // The echo goes on for seconds, and would have been heard.
  expect(rmsIn(plain, SECONDS + 0.05, SECONDS + 0.5)).toBeGreaterThan(0.02);
  expect(rmsIn(faded, SECONDS + 0.05, SECONDS + 0.5)).toBeLessThan(SILENT);
});

test('the reverb of the mix and of single clips fades as well', async ({
  page,
}) => {
  await openTones(page, { mixEffects: { ...dry, space: 60 } });
  await setMixCurves(page, { volume: [FADE_OUT] });
  const mixed = await exportSound(page);
  expect(rmsIn(mixed, SECONDS + 0.05, SECONDS + 0.5)).toBeLessThan(SILENT);

  // The low track alone, once with a fade of the track after its effects.
  await setMixCurves(page, null);
  await setMixSpace(page, 0);
  await edit(page, [
    [
      'SET_TRACK_CLIPS',
      { trackId: 'track-0', clips: [{ ...wholeClip(), space: 80 }] },
    ],
    ['SET_TRACK_MUTE_SOLO', { trackId: 'track-1', mute: true, solo: false }],
  ]);
  const plain = await exportSound(page);
  await setTrackCurves(page, 'track-0', { volume: [FADE_OUT] });
  const faded = await exportSound(page);
  const after = (sound: Sound) =>
    rmsIn(sound, SECONDS + 0.02, SECONDS + 0.3) / rmsIn(sound, 3, 3.9);
  expect(after(plain)).toBeGreaterThan(0.02);
  // What was sent before rings out, but there was less and less of it.
  expect(db(after(faded) / after(plain))).toBeLessThan(-6);
});

test('a track fades with its echo, and the others stay as they are', async ({
  page,
}) => {
  await openTones(page, { effects: { ...dry, echo: 60 } });
  const plain = await exportSound(page);
  await setTrackCurves(page, 'track-0', { volume: [FADE_OUT] });
  const faded = await exportSound(page);
  const at = (sound: Sound, time: number, hz: number) =>
    levelIn(sound, [time - 0.05, time + 0.05], hz);
  for (const time of [5, 6, 7, 7.5]) {
    const ratio = at(faded, time, LOW_HZ) / at(plain, time, LOW_HZ);
    expect(Math.abs(db(ratio / levelOfFade(time)))).toBeLessThan(MAX_DB_OFF);
    expect(
      Math.abs(db(at(faded, time, HIGH_HZ) / at(plain, time, HIGH_HZ))),
    ).toBeLessThan(0.1);
  }
  expect(rmsIn(faded, SECONDS + 0.05, SECONDS + 0.5)).toBeLessThan(SILENT);
});

test('the echo of a part that fades out rings on', async ({ page }) => {
  await openTones(page, { effects: { ...dry, echo: 60 } });
  // Its first second is gone, so there is nothing after it but echoes.
  const part = ramp({ start: 1, end: 2, from: 1, to: 0 });
  await edit(page, [
    [
      'SET_TRACK_CLIPS',
      { trackId: 'track-0', clips: [{ ...wholeClip(), length: 2 }] },
    ],
    ['SET_TRACK_MUTE_SOLO', { trackId: 'track-1', mute: true, solo: false }],
  ]);
  await setTrackCurves(page, 'track-0', { volume: [part] });
  const after = await exportSound(page);
  await setTrackCurves(page, 'track-0', { partVolume: [part] });
  const before = await exportSound(page);

  const during = (sound: Sound) => rmsIn(sound, 2.05, 2.3);
  expect(during(after)).toBeLessThan(SILENT);
  expect(during(before)).toBeGreaterThan(0.005);
});

test('a fade sounds the same live, from the middle, and in a loop', async ({
  page,
}) => {
  await listenToOutput(page);
  await openTones(page, { effects: { ...dry, echo: 40 } });
  await setMixCurves(page, { volume: [FADE_OUT] });
  await setTrackCurves(page, 'track-1', {
    partVolume: [ramp({ start: 4, end: 6, from: 0, to: 1 })],
  });
  const exported = traceOf(await exportSound(page), LOW_HZ);
  const exportedHigh = traceOf(await exportSound(page), HIGH_HZ);

  // It runs already when the recording begins, or its start would be missed.
  await seek(page, 0);
  await page.getByTitle('Play').click();
  const stop = await recordOutput(page);
  await waitForLevel(page, (level) => level > 0.05);
  await waitForLevel(page, (level) => level < SILENT);
  const live = await stop();
  await page.evaluate(() => window.__mawimbi!.playback.pause());
  // The two begin at different moments: they are laid where both are at half.
  const heard = alignFades(traceOf(live, LOW_HZ), exported);
  expectSameTrace(heard.trace, exported, 4.2, 7.8);
  const high = shift(traceOf(live, HIGH_HZ), heard.offset);
  expectSameTrace(high, exportedHigh, 4.3, 7.6);
  expect(getLargestStep(live)).toBeLessThan(MAX_STEP);

  // From the middle: at half of the level at once, not at the full one.
  const full = exported.find(({ time }) => time > 3)!.level;
  await seek(page, HALF);
  await page.getByTitle('Play').click();
  const stopMiddle = await recordOutput(page);
  await waitForLevel(page, (level) => level > 0.2 * full);
  await waitForLevel(page, (level) => level < 0.1 * full);
  const middle = traceOf(await stopMiddle(), LOW_HZ);
  expect(Math.max(...middle.map(({ level }) => level))).toBeLessThan(
    0.56 * full,
  );
  expect(Math.max(...middle.map(({ level }) => level))).toBeGreaterThan(
    0.2 * full,
  );
  await page.evaluate(() => window.__mawimbi!.playback.pause());

  // Each time round it begins at full level again.
  await page.evaluate(() => {
    const { playback } = window.__mawimbi!;
    playback.seekTo(6.5);
    playback.setLoop({ start: 6.5, end: 7.5 });
    playback.play();
  });
  const stopLoop = await recordOutput(page);
  await page.waitForTimeout(LOOPED_MS);
  const looped = await stopLoop();
  await page.evaluate(() => window.__mawimbi!.playback.setLoop(null));
  await page.evaluate(() => window.__mawimbi!.playback.pause());
  const rises = traceOf(looped, LOW_HZ).filter(
    ({ level }, i, all) => i > 1 && level > all[i - 2].level + 0.15 * full,
  );
  expect(
    new Set(rises.map(({ time }) => Math.round(time))).size,
  ).toBeGreaterThan(1);
});

test('a fade has any length, is kept, and taken away exactly', async ({
  page,
  browser,
}) => {
  await openTones(page);
  const project = () =>
    page.evaluate(() => {
      const { tracks, mixCurves } = window.__mawimbi!.project!.getState();
      return { tracks, mixCurves };
    });
  const untouched = await project();
  await openSheet(page);
  await goToMix(page);
  await select(page, 'Mix');
  await fade(page, 'Fade out');
  await fade(page, 'Fade in');
  const [out, into] = (await project()).mixCurves!.volume!;
  expect(out).toMatchObject({ from: 1, to: 0 });
  expect(into).toMatchObject({ from: 0, to: 1 });
  expect((await project()).tracks).toEqual(untouched.tracks);
  await fade(page, 'Fade in', false);
  await fade(page, 'Fade out', false);
  expect((await project()).mixCurves ?? null).toBeNull();

  // Shorter than all of it, by the slider.
  await chooseMode(page, 'Fade out');
  const length = slider(page, 'Fade out');
  await length.press('PageUp');
  await expect(length).not.toHaveAttribute('aria-valuenow', '0');
  const seconds = Number(await length.getAttribute('aria-valuenow'));
  const [short] = (await project()).mixCurves!.volume!;
  expect(short.end).toBeCloseTo(SECONDS, 1);
  expect(short.end - short.start).toBeCloseTo(seconds, 1);
  expect(seconds).toBeLessThan(SECONDS / 2);
  await fade(page, 'Fade out', false);

  await fade(page, 'Fade out');
  const faded = await exportSound(page);
  await page.evaluate(() => window.__mawimbi!.project!.undo());
  expect((await project()).mixCurves ?? null).toBeNull();
  await page.evaluate(() => window.__mawimbi!.project!.redo());

  await page.locator('.bottom-sheet').getByTitle('Close').click();
  await expect(page.locator('.bottom-sheet')).toHaveCount(0);
  const file = await saveProjectFile(page);
  await page.reload();
  await waitForRibbons(page, 2);
  expectSame(faded, await exportSound(page), 0, SECONDS);

  const elsewhere = await openFreshPage(browser);
  await openProjectFile(elsewhere, file);
  await expectTracks(elsewhere, 2);
  expectSame(faded, await exportSound(elsewhere), 0, SECONDS);
  await elsewhere.context().close();
});

test('the ribbons get thinner in a fade of the mix', async ({ page }) => {
  await openTones(page);
  // What has just sounded, left of the glow of the beam itself.
  const lit = async (time: number) => {
    const picture = await pictureAt(page, time);
    const x = beamX(picture);
    return countLit(picture, x - 60 * picture.scale, x - 20 * picture.scale);
  };
  expectNotEmpty(await pictureAt(page, 7.5));
  const before = [await lit(3.5), await lit(7.5)];
  await setMixCurves(page, { volume: [FADE_OUT] });
  await expect.poll(() => lit(7.5)).toBeLessThan(0.8 * before[1]);
  expect(await lit(3.5)).toBeGreaterThan(0.95 * before[0]);
});

/** Of the low track, in what the speakers get. */
async function waitForLevel(
  page: Page,
  isReached: (level: number) => boolean,
): Promise<void> {
  await expect
    .poll(async () => isReached(await getOutputLevel(page, LOW_HZ)), {
      timeout: 30_000,
      intervals: [50],
    })
    .toBe(true);
}

type Trace = { time: number; level: number }[];
type EditCommand = Parameters<
  NonNullable<NonNullable<typeof window.__mawimbi>['project']>['edit']
>[0][number];

async function openTones(
  page: Page,
  {
    mixEffects,
    effects,
  }: { mixEffects?: typeof dry; effects?: typeof dry } = {},
): Promise<void> {
  const makeTrack = (frequencyHz: number) => ({
    file: makeWavFixture([
      { kind: 'tone', seconds: SECONDS, frequencyHz, level: 0.2 },
    ]),
    duration: SECONDS,
    unit: 'note' as const,
  });
  await seedProject(page, {
    ...PROJECT,
    mixEffects,
    tracks: [
      { ...makeTrack(LOW_HZ), effects, instrument: 'guitar' },
      { ...makeTrack(HIGH_HZ), instrument: 'vocals' },
    ],
  });
  for (const [i, midi] of [69, 102].entries()) {
    await seedAnalysis(page, `track-${i}`, {
      notes: [{ midi, start: 0, seconds: SECONDS }],
      beatSeconds: 0.5,
      seconds: SECONDS,
    });
  }
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 2);
}

function edit(page: Page, commands: EditCommand[]) {
  return page.evaluate(
    (commands) => window.__mawimbi!.project!.edit(commands),
    commands,
  );
}

const setMixCurves = (page: Page, curves: Curves | null) =>
  edit(page, [['SET_MIX_CURVES', { curves }]]);

const setTrackCurves = (page: Page, trackId: string, curves: Curves | null) =>
  edit(page, [['SET_TRACK_CURVES', { trackId, curves }]]);

const setMixSpace = (page: Page, amount: number) =>
  edit(page, [['SET_MIX_EFFECT', { effectId: 'space', amount }]]);

const wholeClip = () => ({ id: 'whole', start: 0, offset: 0, length: SECONDS });

/** The export leaves out the end of a file where nothing is to be heard. */
const rmsIn = ({ samples, sampleRate }: Sound, from: number, to: number) => {
  const heard = cut(samples, sampleRate, from, to);
  return heard.length === 0 ? 0 : getRms(heard);
};

const seek = (page: Page, time: number) =>
  page.evaluate((time) => window.__mawimbi!.playback.seekTo(time), time);

const traceOf = ({ samples, sampleRate }: Sound, hz: number): Trace =>
  traceLevel(samples, sampleRate, hz);

/** Moved in time, so that both have faded to half at the same moment. */
function alignFades(trace: Trace, goal: Trace) {
  const offset = findHalf(goal) - findHalf(trace);
  return { trace: shift(trace, offset), offset };
}

const shift = (trace: Trace, seconds: number): Trace =>
  trace.map(({ time, level }) => ({ time: time + seconds, level }));

function findHalf(trace: Trace): number {
  const half = Math.max(...trace.map(({ level }) => level)) / 2;
  const i = trace.findLastIndex(({ level }) => level >= half);
  const [before, after] = [trace[i], trace[i + 1]];
  const share = (before.level - half) / (before.level - after.level);
  return before.time + share * (after.time - before.time);
}

function expectSameTrace(a: Trace, b: Trace, from: number, to: number): void {
  const loudest = Math.max(...b.map(({ level }) => level));
  for (const { time, level } of b) {
    if (time < from || time > to) continue;
    const i = a.findIndex((point) => point.time > time);
    expect(i, `heard at ${time}`).toBeGreaterThan(0);
    const [before, after] = [a[i - 1], a[i]];
    const share = (time - before.time) / (after.time - before.time);
    const other = before.level + share * (after.level - before.level);
    expect(Math.abs(other - level) / loudest, `at ${time}`).toBeLessThan(0.03);
  }
}
