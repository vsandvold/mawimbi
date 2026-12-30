/**
 * What the picture shows is what is selected, while the edit sheet is open
 * (spec 014, goals 4 and 5).
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  pinchTimeline,
  test,
  touchTimeline,
} from './fixtures';
import {
  expectSelected,
  goToMix,
  isPlaying,
  openSheet,
  select,
  expectKind,
  readSelection,
  stopListening,
  tap,
  waitForRest,
} from './helpers/editSheet';
import { getEngineTime } from './helpers/mawimbiBridge';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import {
  expectTracks,
  passFrames,
  readStage,
  readZoom,
  seekAndDraw,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'select-by-zoom', title: 'Select by zoom' };
const BEAT_S = 0.5;
/** Three notes and a pause. */
const PHRASE_S = 4 * BEAT_S;
const PHRASES = 24;
const SECONDS = PHRASES * PHRASE_S;
const SECTION_S = 16 * BEAT_S;
const PRECISION_S = 0.05;
const BEFORE_END_S = 0.04;

/** CI draws without a graphics card, and takes twice as long as here. */
test.describe.configure({ timeout: 60_000 });

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await openSong(page);
});

test('opening, changing and closing the drawer moves neither time nor zoom', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Also in the middle of a phrase, and with more in view than was heard yet.
  const views = [
    [0, 200],
    [0.7, 200],
    [3.3, 800],
    [9.1, 150],
    [10.2, 90],
    [21, 60],
    [17.77, 40],
    [30.3, 20],
    [5, 10],
    [47, 6],
  ];
  for (const [time, zoom] of views) {
    await setZoom(page, zoom);
    await seekAndDraw(page, time);
    const before = await readView(page);
    for (const change of [
      () => openSheet(page),
      () => page.getByTitle('Close').click(),
      () => page.getByTitle('Show effects').click(),
      () => page.getByTitle('Close').click(),
    ]) {
      await change();
      await passFrames(page, 3);
      expect(await readView(page)).toEqual(before);
    }
  }
});

test('nor does it while playing', async ({ page }) => {
  await setZoom(page, 40);
  await seekAndDraw(page, 10);
  const { travel } = await readView(page);
  await page.getByTitle('Play', { exact: true }).click();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(10.3);
  const startedAt = Date.now();
  const time = await getEngineTime(page);
  await openSheet(page);
  await page.getByTitle('Close').click();
  await openSheet(page);
  expect(await isPlaying(page)).toBe(true);
  expect((await readView(page)).travel).toBe(travel);
  const passed = (Date.now() - startedAt) / 1000;
  expect(Math.abs((await getEngineTime(page)) - time - passed)).toBeLessThan(
    0.3,
  );
});

test('name, frame and selected notes agree at every zoom', async ({ page }) => {
  await openSheet(page);
  // At the beam: the second note of the tenth phrase.
  await seekAndDraw(page, 9 * PHRASE_S + BEAT_S + 0.1);
  const expected = [
    [200, 'Note 29 of 72', [18.5, 19]],
    [100, 'Phrase 10 of 24', [18, 19.5]],
    [35, 'Section 3', [16, 23.5]],
    [16, 'Section 2', [16, 31.5]],
    [6, 'Whole track', [0, SECONDS]],
  ] as const;
  for (const [zoom, name, span] of expected) {
    await setZoom(page, zoom);
    await expectSelected(page, name);
    await expectSpan(page, span);
  }
  await goToMix(page);
  await expectKind(page, 'Mix');
  await setZoom(page, 35);
  await expectSelected(page, 'Section 3');
  await expectSpan(page, [16, 24]);
  // A closer look does not lead to anything smaller, nor back to all of it.
  await setZoom(page, 200);
  await expectSelected(page, 'Section 3');
  // Only a panel that opens on another close view means all of it.
  await page.getByTitle('Close').click();
  await openPanelAtMix(page);
  await expectSelected(page, 'Section 3');
  await page.getByTitle('Close').click();
  await setZoom(page, 190);
  await openPanelAtMix(page);
  await expectKind(page, 'Mix');
  await expectSpan(page, [0, SECONDS]);
});

test('letting go of a pinch brings all of the selected part into view', async ({
  page,
}) => {
  await seekAndDraw(page, 9 * PHRASE_S + 0.1);
  await openSheet(page);
  await expectKind(page, 'Note');
  await pinchTimeline(page, 0.5);
  await expectSelected(page, 'Phrase 10 of 24');
  await expectFilled(page);
  await pinchTimeline(page, 0.3);
  await expectKind(page, 'Section');
  await expectFilled(page);
  await pinchTimeline(page, 0.1);
  await expectKind(page, 'Track');
  await expectFilled(page);
  // A small pinch changes nothing for good.
  await pinchTimeline(page, 1.1);
  await expectKind(page, 'Track');
  await expectFilled(page);
  // And back in, down to a note, which is then shown whole as well.
  await pinchTimeline(page, 5);
  await expectKind(page, 'Section');
  await expectFilled(page);
  await pinchTimeline(page, 4);
  await expectKind(page, 'Phrase');
  await expectFilled(page);
  await pinchTimeline(page, 4);
  await expectKind(page, 'Note');
  await expectFilled(page);
  const note = await readSelection(page);
  await touchTimeline(page, async ({ put, slideTo, lift }) => {
    await put({ x: 0.2, y: 0.5 });
    await slideTo({ x: 0.7, y: 0.5 });
    await page.waitForTimeout(200);
    await lift();
  });
  await expectFilled(page);
  expect((await readSelection(page)).start).toBeLessThan(note.start);
});

test('the view moves there smoothly', async ({ page }) => {
  await seekAndDraw(page, 9 * PHRASE_S + 0.1);
  await openSheet(page);
  await page.evaluate(() => {
    const seen: [number, number][] = [];
    Object.assign(window, { seen });
    const watch = () => {
      const { time, params } = window.__mawimbi!.stringMode!.getState()!;
      seen.push([time, params.travel]);
      requestAnimationFrame(watch);
    };
    watch();
  });
  await pinchTimeline(page, 0.5);
  await expectFilled(page);
  const seen = await page.evaluate(
    () => (window as unknown as { seen: [number, number][] }).seen,
  );
  const times = seen.map(([time]) => time);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  const between = times.filter(
    (time) => time > times[0] && time < times.at(-1)!,
  );
  expect(between.length).toBeGreaterThan(1);
});

test('the mix goes from section to all of it, and plays from the start then', async ({
  page,
}) => {
  await seekAndDraw(page, 20);
  await openPanelAtMix(page);
  await expectKind(page, 'Mix');
  await pinchTimeline(page, 0.8);
  await expectSelected(page, 'Section 3');
  await expectFilled(page);
  await pinchTimeline(page, 0.1);
  await expectKind(page, 'Mix');
  await expectFilled(page);
  await page.getByTitle('Play', { exact: true }).click();
  await expect.poll(() => isPlaying(page)).toBe(true);
  expect(await getEngineTime(page)).toBeLessThan(SECONDS / 2);
});

test('all of a track that is in view plays from its start', async ({
  page,
}) => {
  await seekAndDraw(page, 20);
  await openSheet(page);
  await pinchTimeline(page, 0.1);
  await expectFilled(page);
  await pinchTimeline(page, 0.1);
  await expectKind(page, 'Track');
  await expectFilled(page);
  await page.getByTitle('Play', { exact: true }).click();
  await expect.poll(() => isPlaying(page)).toBe(true);
  expect(await getEngineTime(page)).toBeLessThan(SECONDS / 2);
});

test('while playing, a pinch settles the zoom and not the position', async ({
  page,
}) => {
  await setZoom(page, 60);
  await seekAndDraw(page, 10);
  await page.getByTitle('Play', { exact: true }).click();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(10.1);
  await openSheet(page);
  const startedAt = Date.now();
  const time = await getEngineTime(page);
  await pinchTimeline(page, 0.5);
  await expect(async () => {
    const { start, end } = await readSelection(page);
    expect(
      Math.abs((await readHistory(page)) / (end - start) - 1.06),
    ).toBeLessThan(0.01);
  }).toPass();
  expect(await isPlaying(page)).toBe(true);
  const passed = (Date.now() - startedAt) / 1000;
  expect(Math.abs((await getEngineTime(page)) - time - passed)).toBeLessThan(
    0.3,
  );
});

test('without a panel, a pinch leaves the view as it is let go', async ({
  page,
}) => {
  await seekAndDraw(page, 9 * PHRASE_S + 0.1);
  const { time } = await readView(page);
  await pinchTimeline(page, 0.5);
  expect(await readZoom(page)).toBeCloseTo(100, 0);
  const { travel } = await readView(page);
  await passFrames(page, 20);
  expect(await readView(page)).toEqual({ time, travel });
  expect(await readZoom(page)).toBeCloseTo(100, 0);
});

for (const kind of ['Phrase', 'Section'] as const) {
  test(`a swipe comes to rest at the end of a ${kind.toLowerCase()}`, async ({
    page,
  }) => {
    await openSheet(page);
    await seekAndDraw(page, 9 * PHRASE_S + BEAT_S);
    await select(page, kind);
    // So that a swipe reaches the next one, in either direction.
    await setZoom(page, kind === 'Section' ? 35 : 100);
    const ends = [];
    for (const [from, to] of [
      [0.8, 0.2],
      [0.5, 0.3],
      [0.2, 0.8],
      [0.3, 0.35],
    ]) {
      await touchTimeline(page, async ({ put, slideTo, lift }) => {
        await put({ x: from, y: 0.5 });
        await slideTo({ x: to, y: 0.5 });
        await lift();
      });
      ends.push(await expectAtEnd(page));
    }
    expect(ends[0]).toBeGreaterThan(10 * PHRASE_S);
    expect(ends[2]).toBeLessThan(ends[1]);
  });
}

test('a swipe over the mix rests at a section, and with everything nowhere', async ({
  page,
}) => {
  await openSheet(page);
  await goToMix(page);
  await seekAndDraw(page, 1);
  await select(page, 'Section');
  await expectSpan(page, [0, SECTION_S]);
  await touchTimeline(page, async ({ put, flickTo }) => {
    await put({ x: 0.6, y: 0.5 });
    await flickTo({ x: 0.2, y: 0.5 });
  });
  const end = await expectAtEnd(page);
  expect(end % SECTION_S).toBeLessThan(PRECISION_S);
  expect(end).toBeGreaterThan(SECTION_S);

  await select(page, 'Mix');
  const before = await getEngineTime(page);
  await touchTimeline(page, async ({ put, slideTo, lift }) => {
    await put({ x: 0.4, y: 0.5 });
    await slideTo({ x: 0.45, y: 0.5 });
    await page.waitForTimeout(200);
    await lift();
  });
  await expect.poll(() => getEngineTime(page)).toBeLessThan(before - 0.2);
  await expectSpan(page, [0, SECONDS]);
});

test('a phrase that becomes longer moves neither the view nor the selection', async ({
  page,
}) => {
  await openSheet(page);
  await seekAndDraw(page, 4 * PHRASE_S);
  await select(page, 'Phrase');
  const end = await expectAtEnd(page);
  expect(end).toBeCloseTo(4 * PHRASE_S + 3 * BEAT_S, 2);
  const before = await readView(page);

  await tap(page, 'Longer');
  await expect.poll(() => isPlaying(page)).toBe(true);
  await stopListening(page);
  await seekAndDraw(page, before.time);
  await expectSelected(page, 'Phrase 5 of 24');
  expect((await readView(page)).travel).toBe(before.travel);

  // Heard to its end, it goes back to where it was.
  await page.getByTitle('Hear it').click();
  await expect.poll(() => isPlaying(page)).toBe(true);
  await expect.poll(() => isPlaying(page), { timeout: 15_000 }).toBe(false);
  await waitForRest(page);
  const after = await readView(page);
  expect(after.travel).toBe(before.travel);
  expect(after.time).toBeCloseTo(before.time, 2);
  await expectSelected(page, 'Phrase 5 of 24');
});

test('a section can begin on another beat, and stays there', async ({
  page,
}) => {
  await openSheet(page);
  await goToMix(page);
  await seekAndDraw(page, SECTION_S + 1);
  await select(page, 'Section');
  // So that one swipe reaches the next one.
  await setZoom(page, 35);
  // Moved by two beats, sections begin there from now on.
  const later = 2 * BEAT_S;
  await tap(page, 'Later');
  await tap(page, 'Later');
  // Heard to its end, it is at the beam again.
  await expect.poll(() => isPlaying(page)).toBe(true);
  await expect.poll(() => isPlaying(page), { timeout: 15_000 }).toBe(false);
  await waitForRest(page);
  await expectSpan(page, [SECTION_S + later, 2 * SECTION_S + later]);
  await expectAtEnd(page);
  // The next one begins where it ends.
  await touchTimeline(page, async ({ put, slideTo, lift }) => {
    await put({ x: 0.8, y: 0.5 });
    await slideTo({ x: 0.2, y: 0.5 });
    await page.waitForTimeout(200);
    await lift();
  });
  await expectAtEnd(page);
  await expectSpan(page, [2 * SECTION_S + later, 3 * SECTION_S + later]);
});

test('a section of a track can begin with another phrase, and stays there', async ({
  page,
}) => {
  await openSheet(page);
  await seekAndDraw(page, SECTION_S + 1);
  await select(page, 'Section');
  const before = await readSelection(page);
  await tap(page, 'Section later');
  await expectAtEnd(page);
  const after = await readSelection(page);
  expect(after.start).toBeCloseTo(before.start + PHRASE_S, 1);
  expect(after.end).toBeCloseTo(before.end + PHRASE_S, 1);
  await tap(page, 'Section earlier');
  await expectAtEnd(page);
  const again = await readSelection(page);
  expect(again.start).toBeCloseTo(before.start, 1);
  expect(again.end).toBeCloseTo(before.end, 1);
});

type Span = readonly [number, number];

/** The end of what is selected is at the beam. Returns where that is. */
async function expectAtEnd(page: Page): Promise<number> {
  await waitForRest(page);
  await expect(async () => {
    const { end } = await readSelection(page);
    const { time } = await readStage(page);
    expect(Math.abs(end - BEFORE_END_S - time)).toBeLessThan(PRECISION_S);
    expect(await getEngineTime(page)).toBeCloseTo(time, 3);
  }).toPass();
  return (await readSelection(page)).end;
}

/** The mix is what a project opens with. */
async function openPanelAtMix(page: Page): Promise<void> {
  await page.getByTitle('Edit notes').click();
  await expect(page.locator('.edit-sheet')).toBeVisible();
}

/** From its start to its end, the selected part takes the width up to the beam. */
async function expectFilled(page: Page): Promise<void> {
  await waitForRest(page);
  await expect(async () => {
    const { start, end } = await readSelection(page);
    const { time } = await readStage(page);
    expect(Math.abs(end - time)).toBeLessThan(BEFORE_END_S + 0.02);
    const share = (end - start) / (await readHistory(page));
    // The next note can be a few ms shorter.
    expect(share).toBeGreaterThan(0.9);
    expect(share).toBeLessThan(1);
    expect(await getEngineTime(page)).toBeCloseTo(time, 3);
  }).toPass();
}

/** Seconds from the left end to the beam, which is at three quarters. */
async function readHistory(page: Page): Promise<number> {
  return 1.5 * (await readView(page)).travel;
}

/** Of the selection, and of its frame in the strip, to a pixel. */
async function expectSpan(page: Page, [from, to]: Span): Promise<void> {
  await expect(async () => {
    const { start, end } = await readSelection(page);
    expect(start).toBeCloseTo(from, 1);
    expect(end).toBeCloseTo(to, 1);
    const strip = (await page.locator('.overview-strip').boundingBox())!;
    const frame = (await page.locator('.overview-strip__frame').boundingBox())!;
    const toPx = (time: number) => (time / SECONDS) * strip.width;
    expect(Math.abs(frame.x - strip.x - toPx(from))).toBeLessThan(1.5);
    expect(Math.abs(frame.width - toPx(to - from))).toBeLessThan(1.5);
  }).toPass();
}

/** As a pinch would. */
async function setZoom(page: Page, pixelsPerSecond: number): Promise<void> {
  await page.evaluate(async (value) => {
    const modulePath = '/src/features/timeline/zoomSignals.ts';
    const zoom: typeof import('../src/features/timeline/zoomSignals') =
      await import(/* @vite-ignore */ modulePath);
    zoom.setZoom(value);
  }, pixelsPerSecond);
  await waitForRest(page);
}

async function readView(page: Page) {
  const { time, params } = await readStage(page);
  return { time, travel: params.travel };
}

async function openSong(page: Page): Promise<void> {
  const rest = { kind: 'silence' as const, seconds: BEAT_S };
  const makeTrack = (midis: number[]) =>
    makeWavFixture(
      Array.from({ length: PHRASES }, () => [
        ...midis.map((midi) => ({
          kind: 'note' as const,
          seconds: BEAT_S,
          midis: [midi],
        })),
        rest,
      ]).flat(),
    );
  const lines = [
    [45, 52, 50],
    [69, 72, 76],
  ];
  await seedProject(page, {
    ...PROJECT,
    tracks: lines.map((midis, i) => ({
      file: makeTrack(midis),
      duration: SECONDS,
      instrument: i === 0 ? 'bass' : 'vocals',
      tempo: { bpm: 120, confidence: 4 },
    })),
  });
  for (const [i, midis] of lines.entries()) {
    await seedAnalysis(page, `track-${i}`, {
      notes: Array.from({ length: PHRASES }, (_, phrase) =>
        midis.map((midi, note) => ({
          midi,
          start: phrase * PHRASE_S + note * BEAT_S,
          seconds: BEAT_S,
        })),
      ).flat(),
      beatSeconds: BEAT_S,
      seconds: SECONDS,
    });
  }
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 2);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 2);
}
