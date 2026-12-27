/**
 * Editing the note at the beam, on a phone (spec 013, N1 to N4 and N6).
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import { swipeTimeline } from './helpers/gestures';
import { getEngineTime } from './helpers/mawimbiBridge';
import { cut, getLevelAt, getPeak } from './helpers/measureSound';
import {
  openFreshPage,
  openProjectFile,
  saveProjectFile,
} from './helpers/projectFile';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import {
  expectTracks,
  readStage,
  scrubTo,
  waitForRibbons,
} from './helpers/stringMode';
import { catchWavDownload } from './helpers/wavFile';

const PROJECT = { id: 'edit-notes', title: 'Edit notes' };
const PHONE = { width: 360, height: 640 };
const PAD = 'track-0';
const MELODY = 'track-1';

const NOTE_S = 0.5;
const BEAT_S = 0.5;
const PAUSE_S = 1;
/** Two phrases of four, whose notes touch, and a third one. */
const PHRASES = [
  [60, 64, 62, 67],
  [69, 65, 60, 72],
  [71, 67, 62, 60],
];
const MIDIS = PHRASES.flat();
const PHRASE_S = 4 * NOTE_S + PAUSE_S;
const SECONDS = PHRASES.length * PHRASE_S;
const PAD_MIDI = 45;
const START_S = 0.04;

const noteStart = (index: number) =>
  Math.floor(index / 4) * PHRASE_S + (index % 4) * NOTE_S;
const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const db = (ratio: number) => 20 * Math.log10(ratio);

test.use({ viewport: PHONE, hasTouch: true });

test.describe('the note at the beam', () => {
  test('is stepped to, removed, heard, and restored', async ({ page }) => {
    await listenToOutput(page);
    await openMelody(page);
    await openSheet(page);
    await expectSelected(page, 'Note 1 of 12');

    await page.getByTitle('Next note').click();
    await page.getByTitle('Next note').click();
    await expectSelected(page, 'Note 3 of 12');
    await expect.poll(() => getEngineTime(page)).toBeCloseTo(1.25, 1);
    const landing = await getEngineTime(page);

    await tap(page, 'Remove');
    // Two beats before it, in the mix.
    await expect.poll(() => isPlaying(page)).toBe(true);
    expect(await getEngineTime(page)).toBeLessThan(landing);
    await expect
      .poll(() => getOutputLevel(page, toHz(PAD_MIDI)))
      .toBeGreaterThan(0.01);
    await expect.poll(() => isPlaying(page)).toBe(false);
    await expect.poll(() => getEngineTime(page)).toBeCloseTo(landing, 2);
    await expectSelected(page, 'Note 3 of 12');
    await expect(page.locator('.edit-sheet')).toContainText('removed');
    await expect(page.locator('.removed-note__outline')).toBeVisible();
    expect(await getHeardNotes(page)).toEqual([
      0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);

    await tap(page, 'Restore');
    await expect.poll(() => getClips(page)).toBeUndefined();
    await expect(page.locator('.removed-note__outline')).toBeHidden();
  });

  test('is the last that began, and the picture stays', async ({ page }) => {
    await openMelody(page);
    await openSheet(page);
    // Just before the sixth one.
    const time = noteStart(5) - 0.05;
    await scrubTo(page, time);
    await expectSelected(page, 'Note 5 of 12');
    const { time: shown, params } = await readStage(page);
    expect(shown).toBeCloseTo(time, 2);

    // Nor does the sheet change what is shown, when it goes and comes back.
    const layers = (await readStage(page)).layers;
    await page.getByTitle('Close').click();
    await expect(page.locator('.edit-sheet')).toBeHidden();
    const closed = await readStage(page);
    expect(closed.time).toBe(shown);
    expect(closed.params).toEqual(params);
    expect(closed.layers).toEqual(layers);
    await openSheet(page);
    await expectSelected(page, 'Note 5 of 12');
    expect((await readStage(page)).time).toBe(shown);
  });

  test('is the last one heard after a pause', async ({ page }) => {
    await openMelody(page);
    await openSheet(page);
    await page.getByTitle('Play', { exact: true }).click();
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(1.2);
    await page.getByTitle('Pause').click();
    const time = await getEngineTime(page);
    await page.waitForFunction(() => !window.__mawimbi!.playback.isPlaying);
    const heard = MIDIS.findLastIndex((_, i) => noteStart(i) <= time);
    await expectSelected(page, `Note ${heard + 1} of 12`);
    expect(await getEngineTime(page)).toBe(time);
  });

  test('is one of a phrase, a section and a track, which the strip frames', async ({
    page,
  }) => {
    await openMelody(page);
    await openSheet(page);
    await expect(page.locator('.overview-strip')).toHaveCSS('opacity', '1');
    await expectFrame(page, 0, NOTE_S);

    await tap(page, 'Phrase');
    await expectSelected(page, 'Phrase 1 of 3');
    await expectFrame(page, 0, 4 * NOTE_S);
    await page.getByTitle('Next phrase').click();
    await expectFrame(page, PHRASE_S, PHRASE_S + 4 * NOTE_S);

    await page.getByTitle('Previous phrase').click();
    await tap(page, 'Section');
    await expectSelected(page, 'Phrases 1–3 of 3');
    await tap(page, 'Shorter');
    await expectSelected(page, 'Phrases 1–2 of 3');
    await expectFrame(page, 0, PHRASE_S + 4 * NOTE_S);

    await tap(page, 'Track');
    await expectSelected(page, 'Whole track');
    await expectFrame(page, 0, SECONDS);

    // The same buttons do the same to all of it.
    await tap(page, 'Remove');
    await expect.poll(() => getClips(page)).toEqual([]);
    await tap(page, 'Restore');
    await expect.poll(() => getClips(page)).toBeUndefined();
    await tap(page, 'Effects');
    await expect(page.getByLabel('Echo amount')).toBeVisible();
  });

  test('is split and joined in two taps, and that is kept', async ({
    page,
    browser,
  }) => {
    await openMelody(page);
    await openSheet(page);
    await tap(page, 'Split');
    await expectSelected(page, 'Note 1 of 13');
    await tap(page, 'Join');
    await expectSelected(page, 'Note 1 of 12');
    await tap(page, 'Join');
    await expectSelected(page, 'Note 1 of 11');
    // Both notes are one now, and go together.
    await expectFrame(page, 0, 2 * NOTE_S);
    const sheet = page.locator('.bottom-sheet');
    await sheet.getByTitle('Undo').click();
    await expectSelected(page, 'Note 1 of 12');
    await sheet.getByTitle('Redo').click();
    await expectSelected(page, 'Note 1 of 11');

    await expect.poll(() => getStoredJoins(page)).toBe(1);
    await page.reload();
    await waitForRibbons(page, 2);
    await dismissFullscreenOverlay(page);
    await openSheet(page);
    await expectSelected(page, 'Note 1 of 11');

    await page.getByTitle('Close').click();
    const toolbar = page.locator('.toolbar-sheet__header');
    const box = (await toolbar.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 60, { steps: 5 });
    await page.mouse.up();
    const file = await saveProjectFile(page);
    const fresh = await openFreshPage(browser);
    await openProjectFile(fresh, file);
    await waitForRibbons(fresh, 2);
    const joined = await fresh.evaluate(
      () => window.__mawimbi!.project!.getState().tracks[1].boundaries?.joined,
    );
    expect(joined).toHaveLength(1);
    await fresh.context().close();
  });
});

test('all controls are large enough for a finger, and in view', async ({
  page,
}) => {
  await openMelody(page);
  await openSheet(page);
  for (const width of ['Note', 'Phrase', 'Section', 'Track']) {
    await tap(page, width);
    const buttons = page.locator(
      '.edit-sheet button, .edit-sheet__history button, .track-switcher button',
    );
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
      const isCut = await button.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      );
      expect(isCut).toBe(false);
    }
  }
});

test.describe('what is heard', () => {
  test('a removed note is gone, and those beside it are as before', async ({
    page,
  }) => {
    await openMelody(page);
    const before = await exportMelody(page);
    await selectNote(page, 2);
    await tap(page, 'Remove');
    const after = await exportMelody(page);

    const middle = (index: number): [number, number] => [
      noteStart(index) + 0.1,
      noteStart(index) + NOTE_S - 0.1,
    ];
    const hz = toHz(MIDIS[2]);
    expect(
      db(levelIn(after, middle(2), hz) / levelIn(before, middle(2), hz)),
    ).toBeLessThan(-50);
    // Another 10 ms belong to the fades.
    expectSame(before, after, 0, noteStart(2) - 0.011);
    expectSame(before, after, noteStart(3) + 0.001, SECONDS);
    expect(getLargestStep(after)).toBeLessThan(1.2 * getLargestStep(before));
  });

  test('softer, louder and moved, it is only itself that changes', async ({
    page,
  }) => {
    await openMelody(page);
    const before = await exportMelody(page);
    const hz = toHz(MIDIS[2]);
    const inside: [number, number] = [noteStart(2) + 0.1, noteStart(3) - 0.1];
    const change = (sound: Sound) =>
      db(levelIn(sound, inside, hz) / levelIn(before, inside, hz));

    await selectNote(page, 2);
    await tap(page, 'Softer');
    await tap(page, 'Softer');
    const softer = await exportMelody(page);
    expect(change(softer)).toBeCloseTo(-6, 1);
    expectSame(before, softer, noteStart(3) + 0.001, SECONDS);

    await selectNote(page, 2);
    await tap(page, 'Louder');
    await tap(page, 'Louder');
    await tap(page, 'Louder');
    expect(change(await exportMelody(page))).toBeCloseTo(3, 1);

    // The last one of its phrase, half a beat into the pause.
    await selectNote(page, 3);
    await tap(page, 'Later');
    const moved = await exportMelody(page);
    const from = noteStart(3);
    const later = BEAT_S / 2;
    const lastHz = toHz(MIDIS[3]);
    expect(levelIn(moved, [from + 0.02, from + 0.22], lastHz)).toBeLessThan(
      0.003 * levelIn(before, [from + 0.02, from + 0.22], lastHz),
    );
    expect(
      levelIn(moved, [from + later + 0.05, from + later + 0.45], lastHz),
    ).toBeCloseTo(levelIn(before, [from + 0.05, from + 0.45], lastHz), 3);
    expect(getLargestStep(moved)).toBeLessThan(1.5 * getLargestStep(before));
    await openSheet(page);
    await expectSelected(page, 'Note 4 of 12');
  });

  test('alone, the edit is played without the other tracks', async ({
    page,
  }) => {
    await listenToOutput(page);
    await openMelody(page);
    await selectNote(page, 8);
    await page.getByTitle('Hear this track alone').click();
    await page.getByTitle('Hear it').click();
    await expect
      // The note is there for half a second only.
      .poll(() => getOutputLevel(page, toHz(MIDIS[8])), { intervals: [50] })
      .toBeGreaterThan(0.01);
    expect(await getOutputLevel(page, toHz(PAD_MIDI))).toBeLessThan(0.001);
    await expect.poll(() => isPlaying(page)).toBe(false);
    // The mix is as it was.
    await page.getByTitle('Close').click();
    await page.getByTitle('Play', { exact: true }).click();
    await expect
      .poll(() => getOutputLevel(page, toHz(PAD_MIDI)))
      .toBeGreaterThan(0.01);
  });
});

test.describe('changing tracks right of the beam', () => {
  for (const isOpen of [false, true]) {
    test(`by a swipe and by the arrows, sheet ${isOpen ? 'open' : 'closed'}`, async ({
      page,
    }) => {
      await openMelody(page);
      if (isOpen) await openSheet(page);
      const { height } = (await page
        .locator('.scrubber__phantom')
        .boundingBox())!;
      const time = await getEngineTime(page);
      await expectFocus(page, MELODY);

      // Not far enough, and slow: the light goes along, and comes back.
      let opacities: number[] = [];
      await swipeTimeline(page, -0.2 * height, {
        beforeRelease: async () => {
          await page.waitForTimeout(400);
          opacities = await readOpacities(page);
        },
      });
      expect(opacities[0]).toBeLessThan(0.75);
      expect(opacities[0]).toBeGreaterThan(0.3);
      expect(opacities[1]).toBeGreaterThan(opacities[0]);
      await expectFocus(page, MELODY);
      await expect.poll(() => readOpacities(page)).toEqual([0.9, 0.9]);

      await swipeTimeline(page, -0.4 * height, {
        beforeRelease: () => page.waitForTimeout(400),
      });
      await expectFocus(page, PAD);
      await expect.poll(() => readOpacities(page)).toEqual([0.9, 0.9]);
      await swipeTimeline(page, 0.4 * height);
      await expectFocus(page, MELODY);

      await swipeTimeline(page, -0.4 * height, { side: 'left' });
      await expectFocus(page, MELODY);

      await page.getByTitle('Track below').click();
      await expectFocus(page, PAD);
      await expect(page.getByTitle('Track below')).toBeDisabled();
      await page.getByTitle('Track above').click();
      await expectFocus(page, MELODY);
      expect(await getEngineTime(page)).toBe(time);
      expect(await isPlaying(page)).toBe(false);
    });
  }
});

type Sound = { samples: Float32Array; sampleRate: number };

/** A melody over a tone that is held, with known notes and beats. */
async function openMelody(page: Page): Promise<void> {
  const silence = { kind: 'silence' as const, seconds: PAUSE_S };
  const file = makeWavFixture(
    PHRASES.flatMap((midis) => [
      ...midis.map((midi) => ({
        kind: 'note' as const,
        seconds: NOTE_S,
        midis: [midi],
      })),
      silence,
    ]),
  );
  const pad = makeWavFixture([
    { kind: 'note', seconds: SECONDS, midis: [PAD_MIDI] },
  ]);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      { file: pad, duration: SECONDS, color: { r: 240, g: 80, b: 90 } },
      { file, duration: SECONDS, instrument: 'vocals' },
    ],
  });
  await seedAnalysis(page, PAD, {
    notes: [{ midi: PAD_MIDI, start: 0, seconds: SECONDS }],
    beatSeconds: BEAT_S,
    seconds: SECONDS,
  });
  await seedAnalysis(page, MELODY, {
    notes: MIDIS.map((midi, i) => ({
      midi,
      start: noteStart(i),
      seconds: NOTE_S,
    })),
    beatSeconds: BEAT_S,
    seconds: SECONDS,
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 2);
}

async function openSheet(page: Page): Promise<void> {
  await page.getByTitle('Edit notes').click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
}

async function selectNote(page: Page, index: number): Promise<void> {
  await scrubTo(page, noteStart(index) + START_S);
  if (!(await page.locator('.edit-sheet').isVisible())) await openSheet(page);
  await expectSelected(page, `Note ${index + 1} of 12`);
}

async function tap(page: Page, name: string): Promise<void> {
  await page
    .locator('.edit-sheet')
    .getByRole('button', { name, exact: true })
    .click();
}

async function expectSelected(page: Page, name: string): Promise<void> {
  await expect(page.locator('.edit-sheet__name')).toHaveText(name);
}

/** To a pixel of the strip, where a note is some 15 wide. */
async function expectFrame(
  page: Page,
  from: number,
  to: number,
): Promise<void> {
  await expect(async () => {
    const strip = (await page.locator('.overview-strip').boundingBox())!;
    const frame = (await page.locator('.overview-strip__frame').boundingBox())!;
    const toPx = (time: number) => (time / SECONDS) * strip.width;
    expect(Math.abs(frame.x - strip.x - toPx(from))).toBeLessThan(1);
    expect(Math.abs(frame.width - toPx(to - from))).toBeLessThan(1);
  }).toPass();
}

async function expectFocus(page: Page, trackId: string): Promise<void> {
  await expect(page.locator('.track-switcher__dot--current')).toHaveAttribute(
    'data-track-id',
    trackId,
  );
}

async function readOpacities(page: Page): Promise<number[]> {
  const { layers } = await readStage(page);
  return [0, 1].map(
    (lane) => layers.find((layer) => layer.lane === lane)!.opacity,
  );
}

function isPlaying(page: Page): Promise<boolean> {
  return page.getByTitle('Pause').isVisible();
}

function getClips(page: Page) {
  return page.evaluate(
    () => window.__mawimbi!.project!.getState().tracks[1].clips,
  );
}

/** Which notes a clip plays the middle of. */
async function getHeardNotes(page: Page): Promise<number[]> {
  const clips = (await getClips(page))!;
  return MIDIS.map((_, i) => i).filter((i) => {
    const middle = noteStart(i) + NOTE_S / 2;
    return clips.some(
      ({ offset, length }) => offset < middle && offset + length > middle,
    );
  });
}

function getStoredJoins(page: Page) {
  return page.evaluate(async (id) => {
    const modulePath = '/src/features/project/ProjectStorageService.ts';
    const storage: typeof import('../src/features/project/ProjectStorageService') =
      await import(/* @vite-ignore */ modulePath);
    const project = await storage.loadProject(id);
    return project?.tracks[1].boundaries?.joined.length;
  }, PROJECT.id);
}

/** Without the other track. The sheet is closed afterwards. */
async function exportMelody(page: Page): Promise<Sound> {
  if (await page.locator('.edit-sheet').isVisible()) {
    await page.getByTitle('Close').click();
  }
  await page.evaluate((trackId) => {
    window.__mawimbi!.project!.edit([
      ['SET_TRACK_MUTE_SOLO', { trackId, mute: true, solo: false }],
    ]);
  }, PAD);
  const { wav } = await catchWavDownload(page, () =>
    page.evaluate(() => window.__mawimbi!.project!.exportMix()),
  );
  return { samples: wav.channels[0], sampleRate: wav.sampleRate };
}

function levelIn(
  { samples, sampleRate }: Sound,
  [from, to]: [number, number],
  frequencyHz: number,
): number {
  return getLevelAt(
    cut(samples, sampleRate, from, to),
    sampleRate,
    frequencyHz,
  );
}

function expectSame(a: Sound, b: Sound, from: number, to: number): void {
  const [x, y] = [a, b].map(({ samples, sampleRate }) =>
    cut(samples, sampleRate, from, to),
  );
  const difference = x.map((sample, i) => sample - y[i]);
  // An exported file is rounded to 16 bits.
  expect(getPeak(difference)).toBeLessThan(2 / 32768);
}

/** A click is a jump from one sample to the next. */
function getLargestStep({ samples }: Sound): number {
  return getPeak(samples.subarray(1).map((sample, i) => sample - samples[i]));
}
