/**
 * A part that is repeated keeps the pulse and the attacks (spec 013, goal 8).
 */
import type { Page } from '@playwright/test';
import {
  CLICK_120BPM_AUDIO,
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import {
  exportSound,
  goToMix,
  openSheet,
  select,
  type Sound,
  tap,
} from './helpers/editSheet';
import { waitForRhythm } from './helpers/mawimbiBridge';
import { cut, getOnsetTimes, getPeak } from './helpers/measureSound';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import { expectTracks, scrubTo, waitForRibbons } from './helpers/stringMode';

const PROJECT = { id: 'arrange-beat', title: 'Arrange beat' };
const BEAT_S = 0.5;
/** A section. */
const PART_BEATS = 16;
/** What `findBeats` takes an onset to be too early by. */
const ONSET_LEAD_S = 0.013;

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

test('16 beats of a click, three times in a row, as the beat was found', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await seedProject(page, {
    ...PROJECT,
    tracks: [{ file: CLICK_120BPM_AUDIO }],
  });
  await open(page, 1);
  await waitForRhythm(page, 'track-0');
  const before = await exportSound(page);

  await openSheet(page);
  await goToMix(page);
  const first = getOnsetTimes(before.samples, before.sampleRate)[0];
  await scrubTo(page, first + PART_BEATS * BEAT_S + 0.1);
  await select(page, 'Section');
  await repeatTwice(page);
  await page.getByTitle('Close').click();
  const after = await exportSound(page);
  expectSteady(before, after, PART_BEATS);
});

test('16 beats of a groove, three times in a row, with a guitar that plays ahead', async ({
  page,
}) => {
  const beats = 48;
  const seconds = beats * BEAT_S;
  const drums = makeWavFixture(
    Array.from({ length: beats }, () => [
      { kind: 'burst' as const, seconds: 0.1 },
      { kind: 'silence' as const, seconds: BEAT_S - 0.1 },
    ]).flat(),
  );
  // On every beat but the first, 30 ms early.
  const ahead = 0.03;
  const guitarStart = BEAT_S - ahead;
  const guitar = makeWavFixture([
    { kind: 'silence', seconds: guitarStart },
    ...Array.from({ length: beats - 1 }, () => [
      { kind: 'note' as const, seconds: 0.2, midis: [81] },
      { kind: 'silence' as const, seconds: BEAT_S - 0.2 },
    ]).flat(),
  ]);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: drums,
        duration: seconds,
        instrument: 'drums',
        tempo: { bpm: 120, confidence: 4 },
      },
      { file: guitar, instrument: 'guitar' },
    ],
  });
  await seedAnalysis(page, 'track-0', {
    notes: [],
    beatSeconds: BEAT_S,
    seconds,
    firstBeat: -ONSET_LEAD_S,
  });
  await seedAnalysis(page, 'track-1', {
    notes: Array.from({ length: beats - 1 }, (_, i) => ({
      midi: 81,
      start: guitarStart + i * BEAT_S,
      seconds: 0.2,
    })),
    beatSeconds: BEAT_S,
    seconds,
  });
  await open(page, 2);
  const parts = await exportEach(page);

  await openSheet(page);
  await goToMix(page);
  await scrubTo(page, PART_BEATS * BEAT_S + 0.1);
  await select(page, 'Section');
  await repeatTwice(page);
  await page.getByTitle('Close').click();
  const arranged = await exportEach(page);
  expectSteady(parts[0], arranged[0], PART_BEATS);
  // It has none on the first beat.
  expectSteady(parts[1], arranged[1], PART_BEATS - 1);
  // The two are as far apart as they were.
  const [hit, note] = arranged.map(
    ({ samples, sampleRate }) =>
      getOnsetTimes(samples, sampleRate)[2 * PART_BEATS + 4],
  );
  const [hitBefore, noteBefore] = parts.map(
    ({ samples, sampleRate }) =>
      getOnsetTimes(samples, sampleRate)[2 * PART_BEATS + 4],
  );
  expect(note - hit).toBeCloseTo(noteBefore - hitBefore, 2);
});

async function open(page: Page, tracks: number): Promise<void> {
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, tracks);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, tracks);
}

/** The second tap repeats the copy that the first one made. */
async function repeatTwice(page: Page): Promise<void> {
  const name = page.locator('.edit-status');
  for (let i = 0; i < 2; i++) {
    const before = await name.innerText();
    await tap(page, 'Copy');
    await tap(page, 'Paste');
    await expect(name).not.toHaveText(before);
  }
}

async function exportEach(page: Page): Promise<Sound[]> {
  const sounds: Sound[] = [];
  for (const muted of ['track-1', 'track-0']) {
    await mute(page, muted, true);
    sounds.push(await exportSound(page));
    await mute(page, muted, false);
  }
  return sounds;
}

function mute(page: Page, trackId: string, mute: boolean): Promise<unknown> {
  return page.evaluate(
    ([trackId, mute]) =>
      window.__mawimbi!.project!.edit([
        [
          'SET_TRACK_MUTE_SOLO',
          { trackId: trackId as string, mute: mute as boolean, solo: false },
        ],
      ]),
    [trackId, mute] as const,
  );
}

/** `first` is the first attack of the part, which was repeated twice. */
function expectSteady(before: Sound, after: Sound, first: number): void {
  const onsetsBefore = getOnsetTimes(before.samples, before.sampleRate);
  const onsets = getOnsetTimes(after.samples, after.sampleRate);
  expect(onsets).toHaveLength(onsetsBefore.length + 2 * PART_BEATS);
  for (const [i, onset] of onsets.slice(1).entries()) {
    expect(Math.abs(onset - onsets[i] - BEAT_S)).toBeLessThan(0.01);
  }
  // Each attack is as loud as the one that it is a copy of.
  const copied = onsetsBefore.slice(first, first + PART_BEATS);
  const sources = [
    ...onsetsBefore.slice(0, first + PART_BEATS),
    ...copied,
    ...copied,
    ...onsetsBefore.slice(first + PART_BEATS),
  ];
  for (const [i, onset] of onsets.entries()) {
    const change = getAttack(after, onset) / getAttack(before, sources[i]);
    // A cut fades in over 10 ms, and an onset is found to about one.
    expect(change).toBeGreaterThan(0.92);
    expect(change).toBeLessThan(1.02);
  }
}

function getAttack({ samples, sampleRate }: Sound, onset: number): number {
  const from = Math.max(0, onset - 0.002);
  return getPeak(cut(samples, sampleRate, from, onset + 0.02));
}
