/**
 * Spec 010, milestone 5: every row of decision 10's table. The finer points of
 * the scroll controller (spec 002) are held in `StringTimeline.test.tsx`. What
 * is checked here is that real gestures reach it along the right axis, and
 * that the picture follows.
 *
 * Recording has its own file, because it needs a microphone.
 */
import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO,
  LONG_AUDIO_10S,
  makeWavFixture,
  pinchTimeline,
  SHORT_AUDIO,
  stopPlaybackTrace,
  swipeTimeline,
  swipeTimelineHorizontal,
  test,
  touchTap,
  tracePlaybackState,
  uploadAudioFile,
} from './fixtures';
import type { Locator, Page } from '@playwright/test';
import { BAND, BAND_SECONDS } from './helpers/bandFixture';
import {
  getEffectsHash,
  getEngineAndWallTime,
  getEngineTime,
  getFirstTrackId,
  waitForBackgroundAnalysis,
} from './helpers/mawimbiBridge';
import {
  beamX,
  DEFAULT_ZOOM,
  expectNotEmpty,
  median,
  passFrames,
  pictureAt,
  readPicture,
  readStage,
  readTracks,
  rowProfile,
  scrubTo,
  slideShare,
  STRING_PROJECT,
  waitForRibbons,
} from './helpers/stringMode';

const TAP_MS = 60;
const SWIPE_PX = 200;
const FULL_LIGHT = 0.9;
const DIMMED = 0.5;
const DRAG_TARGET = 0.75;
const NUDGE_PX = 5;
const DRAG_STEPS = 10;
const FRAME_MS = 16;
const ANALYSIS_TIMEOUT_MS = 30_000;

const HELD_NOTE = { kind: 'note', midis: [60], partials: [1, 0.5] } as const;

const phantom = (page: Page) => page.locator('.scrubber__phantom');
const playButton = (page: Page) => page.getByTitle('Play');
const pauseButton = (page: Page) => page.getByTitle('Pause');
const drawnTime = async (page: Page) => (await readStage(page)).time;
const opacities = async (page: Page) =>
  (await readTracks(page)).map(({ opacity }) => opacity);

async function openWith(page: Page, ...files: string[]): Promise<void> {
  await page.goto(STRING_PROJECT);
  let tracks = 0;
  for (const file of files) {
    await uploadAudioFile(page, file);
    await waitForRibbons(page, ++tracks);
  }
  await dismissFullscreenOverlay(page);
}

/** The transport's time once a debounced seek has landed on what is drawn. */
async function expectSoughtTo(page: Page, near: number): Promise<void> {
  await expect.poll(() => getEngineTime(page)).toBeCloseTo(near, 0);
  await expect
    .poll(async () => (await drawnTime(page)) - (await getEngineTime(page)))
    .toBeCloseTo(0, 6);
}

/** The trace is taken once per frame, and a busy machine draws one a second. */
async function playbackTrace(page: Page) {
  await passFrames(page, 2);
  return stopPlaybackTrace(page);
}

test.describe('String mode: transport', () => {
  test.use({ hasTouch: true });

  test('a tap plays, and another one pauses', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await tracePlaybackState(page);
    await touchTap(page, TAP_MS);
    await expect(pauseButton(page)).toBeVisible();
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(0.3);
    await touchTap(page, TAP_MS);
    await expect(playButton(page)).toBeVisible();
    const trace = await playbackTrace(page);
    expect(trace.map(({ title }) => title)).toEqual(['Pause', 'Play']);
  });

  test('space plays and pauses, rewind goes back', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await page.keyboard.press('Space');
    await expect(pauseButton(page)).toBeVisible();
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(0.5);
    await page.keyboard.press('Space');
    await expect(playButton(page)).toBeVisible();

    await page.getByTitle('Rewind').click();
    await expect.poll(() => drawnTime(page)).toBeCloseTo(0, 6);
    await expect
      .poll(() => phantom(page).evaluate((el) => el.scrollLeft))
      .toBe(0);
  });

  test('playback stops at the end, and starts over from there', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO);
    const end = 2;
    await scrubTo(page, end - 0.4);
    await playButton(page).click();
    await expect(pauseButton(page)).toBeVisible();
    await expect(playButton(page)).toBeVisible();
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(end - 0.1);

    await playButton(page).click();
    await expect(pauseButton(page)).toBeVisible();
    await expect.poll(() => drawnTime(page)).toBeLessThan(end / 2);
  });
});

test.describe('String mode: scrubbing', () => {
  test.use({ hasTouch: true });

  test('dragging left goes later, dragging right goes earlier', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 4);
    await swipeTimelineHorizontal(page, SWIPE_PX);
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(4.5);
    await expect
      .poll(async () => (await getEngineTime(page)) - (await drawnTime(page)))
      .toBeCloseTo(0, 6);

    const later = await getEngineTime(page);
    await swipeTimelineHorizontal(page, -SWIPE_PX);
    await expect.poll(() => getEngineTime(page)).toBeLessThan(later - 0.5);
    await expect(playButton(page)).toBeVisible();
  });

  test('a finger may rest in the middle of a drag', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 4);
    await withFinger(page, async (moveBy) => {
      await moveBy(-60);
      // Resting commits the seek, and the finger is still down.
      await expect.poll(() => getEngineTime(page)).toBeGreaterThan(4.1);
      const atRest = await getEngineTime(page);
      await moveBy(-140);
      await expect.poll(() => drawnTime(page)).toBeGreaterThan(atRest + 0.6);
    });
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(4.8);
    await expect(playButton(page)).toBeVisible();
  });

  test('the whole song shows while scrubbing, and only then', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO_10S);
    const strip = page.locator('.overview-strip');
    const marker = page.locator('.overview-strip__now');
    await expect(strip).toHaveCSS('opacity', '0');

    await scrubTo(page, 5);
    await expect(strip).toHaveCSS('opacity', '1');
    const box = (await strip.boundingBox())!;
    const { x, width } = (await marker.boundingBox())!;
    expect((x + width / 2 - box.x) / box.width).toBeCloseTo(0.5, 1);
    // One tone from start to end: a thin line, all the way at one height.
    const { share, rows } = await strip
      .locator('canvas')
      .evaluate((element) => {
        const { width, height } = element as HTMLCanvasElement;
        const { data } = (element as HTMLCanvasElement)
          .getContext('2d')!
          .getImageData(0, 0, width, height);
        const columns = new Set<number>();
        const rows = new Set<number>();
        for (let i = 0; i < width * height; i++) {
          if (data[i * 4 + 3] < 100) continue;
          columns.add(i % width);
          rows.add(Math.floor(i / width));
        }
        return { share: columns.size / width, rows: rows.size / height };
      });
    expect(rows).toBeLessThan(0.25);
    expect(share).toBeGreaterThan(0.95);
    await expect(strip).toHaveCSS('opacity', '0');

    await playButton(page).click();
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(5.3);
    await expect(strip).toHaveCSS('opacity', '0');
  });

  test('a mouse may let go outside the timeline', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    const box = (await phantom(page).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 200, { steps: 5 });
    await page.mouse.move(box.x + 150, box.y + box.height + 20, { steps: 5 });
    await page.mouse.up();

    await expect(page.locator('.overview-strip')).toHaveCSS('opacity', '0');
    await page.mouse.click(box.x + 200, box.y + 200);
    await expect(pauseButton(page)).toBeVisible();
  });

  test('momentum carries on after the finger has left', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await withFinger(page, (moveBy) => moveBy(-SWIPE_PX));
    await expect
      .poll(() => phantom(page).evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(SWIPE_PX + 20);
    await expect
      .poll(() => getEngineTime(page))
      .toBeGreaterThan(SWIPE_PX / DEFAULT_ZOOM);
    await expect
      .poll(async () => (await drawnTime(page)) - (await getEngineTime(page)))
      .toBeCloseTo(0, 6);
  });

  test('scrubbing while playing pauses, then plays on from there', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO_10S);
    await playButton(page).click();
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(0.2);
    await tracePlaybackState(page);
    const countRests = await traceFingerRests(page);
    await swipeTimelineHorizontal(page, 2 * SWIPE_PX);
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(2);
    // The transport follows once the timeline has come to rest.
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(2);
    await expect(pauseButton(page)).toBeVisible();
    const titles = (await playbackTrace(page)).map(({ title }) => title);
    const pauses = titles.length / 2;
    expect(titles).toEqual(Array(pauses).fill(['Play', 'Pause']).flat());
    // One pause per movement. On a busy machine the page can get the finger's
    // events so late that it seems to rest on the way, which resumes playing.
    expect(pauses).toBeGreaterThanOrEqual(1);
    expect(pauses).toBeLessThanOrEqual(1 + (await countRests()));
  });

  test('a swipe across time neither seeks nor plays', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 4);
    await swipeTimeline(page, SWIPE_PX);
    expect(await getEngineTime(page)).toBeCloseTo(4, 3);
    await expect(playButton(page)).toBeVisible();
  });
});

test.describe('String mode: wheel and trackpad', () => {
  test('the wheel goes later when turned up', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await phantom(page).hover();
    await page.mouse.wheel(0, -2 * SWIPE_PX);
    await expectSoughtTo(page, (2 * SWIPE_PX) / DEFAULT_ZOOM);
  });

  test('a sideways trackpad scroll moves time', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 2);
    await phantom(page).hover();
    await page.mouse.wheel(SWIPE_PX, 0);
    await expectSoughtTo(page, 2 + SWIPE_PX / DEFAULT_ZOOM);
  });
});

test.describe('String mode: zoom', () => {
  test.use({ hasTouch: true });

  const zoomOf = async (page: Page) => {
    const { travel } = (await readStage(page)).params;
    return DEFAULT_ZOOM * (0.5 / travel) ** 2; // atZoom, solved for the zoom
  };

  test('a pinch while playing neither pauses nor seeks', async ({ page }) => {
    // Long enough not to end during the pinch on a slow machine.
    await openWith(page, makeWavFixture([{ ...HELD_NOTE, seconds: 30 }]));
    await playButton(page).click();
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(0.2);
    expect(await zoomOf(page)).toBeCloseTo(DEFAULT_ZOOM);

    await tracePlaybackState(page);
    const before = await getEngineAndWallTime(page);
    await pinchTimeline(page, 1.5);
    const after = await getEngineAndWallTime(page);

    expect(await playbackTrace(page)).toHaveLength(0);
    const played = after.engineTime - before.engineTime;
    const elapsed = after.wallTime - before.wallTime;
    expect(Math.abs(played - elapsed)).toBeLessThan(0.4);
    await expect.poll(async () => (await zoomOf(page)) / 300).toBeCloseTo(1, 1);
  });

  test('Ctrl and the wheel zoom, and do not scrub', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 2);
    await phantom(page).hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -200);
    await page.keyboard.up('Control');
    await expect.poll(() => zoomOf(page)).toBeGreaterThan(DEFAULT_ZOOM + 10);
    expect(await getEngineTime(page)).toBeCloseTo(2, 3);
  });

  test('the buttons zoom from 50 to 800 and keep the time', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 2);
    for (const [title, limit] of [
      ['Zoom out', 50],
      ['Zoom in', 800],
    ] as const) {
      await zoomFully(page, title);
      await expect.poll(() => zoomOf(page)).toBeCloseTo(limit);
      expect(await drawnTime(page)).toBeCloseTo(2, 2);
      // Zoom also sets the pace of scrubbing.
      const position = await phantom(page).evaluate((el) => el.scrollLeft);
      expect(position).toBeCloseTo(2 * limit, 0);
    }
  });

  test('the widest zoom still does not scroll', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openWith(page, ...Object.values(BAND).map((b) => makeWavFixture(b)));
    await zoomFully(page, 'Zoom out');
    // Four tracks are still being analysed: on a busy machine the next frame
    // can take more than five seconds.
    await expect
      .poll(() => zoomOf(page), { timeout: ANALYSIS_TIMEOUT_MS })
      .toBeCloseTo(50);

    const shares: number[] = [];
    for (let time = 1.2; time < BAND_SECONDS - 0.2; time += 0.37) {
      const a = await pictureAt(page, time);
      const b = await pictureAt(page, time + 1 / 30);
      shares.push(slideShare(a, b, 0, beamX(a)));
    }
    expect(median(shares)).toBeLessThanOrEqual(0.4);
  });
});

test.describe('String mode: tracks', () => {
  test.use({ hasTouch: true });

  test('with the effects open, a swipe up selects the next track', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await page.getByTitle('Show effects').click();
    // The newest track is in focus, so there is no next one yet.
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await swipeTimeline(page, -SWIPE_PX / 2);
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, DIMMED]);
    await swipeTimeline(page, SWIPE_PX / 2);
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await expect(playButton(page)).toBeVisible();

    await page.getByTitle('Close').click();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, FULL_LIGHT]);
  });

  test('with the effects open, the buttons select, and stop at both ends', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await page.getByTitle('Show effects').click();
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await expect(page.getByTitle('Next track')).toBeDisabled();
    await swipeTimeline(page, SWIPE_PX / 2); // nor does a swipe go further
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);

    await page.getByTitle('Previous track').click();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, DIMMED]);
    await expect(page.getByTitle('Previous track')).toBeDisabled();
    await swipeTimeline(page, -SWIPE_PX / 2);
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, DIMMED]);
  });

  test('with the effects open, a tap plays, and a drag scrubs', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO_10S);
    await page.getByTitle('Show effects').click();
    await tracePlaybackState(page);
    await touchTap(page, TAP_MS);
    await expect(pauseButton(page)).toBeVisible();
    await passFrames(page, 2);
    await touchTap(page, TAP_MS);
    await expect(playButton(page)).toBeVisible();
    expect(await playbackTrace(page)).toHaveLength(2);

    const before = await getEngineTime(page);
    await swipeTimelineHorizontal(page, SWIPE_PX);
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(before + 0.5);
    await expect(playButton(page)).toBeVisible();
  });

  test('a muted track shows only while its effects are open', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await openMixer(page);
    await mute(page.locator('.mixer__channel').last());
    await expect.poll(() => opacities(page)).toEqual([0, FULL_LIGHT]);
    await page.getByTitle('Close').click();
    await page.getByTitle('Show effects').click();
    await expect.poll(() => opacities(page)).toEqual([0, FULL_LIGHT]);
    await page.getByTitle('Previous track').click();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, DIMMED]);
  });

  test('the effects survive losing their track', async ({ page }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await page.getByTitle('Show effects').click();
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    // Behind the drawer only the pointer is kept away; the keyboard is not.
    await page.getByTitle('Undo').evaluate((el) => (el as HTMLElement).click());
    await expect(page.locator('.string-mode__track')).toHaveCount(1);
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT]);
  });

  test('mute hides a track, solo hides the others', async ({ page }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await openMixer(page);
    const newest = page.locator('.mixer__channel').first();
    await newest.getByTitle('On').click();
    await expect(newest.getByTitle('Solo')).toBeVisible();
    await expect.poll(() => opacities(page)).toEqual([0, FULL_LIGHT]);
    await newest.getByTitle('Solo').click();
    await expect(newest.getByTitle('Muted')).toBeVisible();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, 0]);
  });

  test('the fader dims the others while held, and sets the gain', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    const [otherBefore, before] = await readTracks(page);
    await openMixer(page);
    const thumb = page
      .locator('.mixer__channel')
      .first()
      .locator('[data-slot="slider-thumb"]');
    const decibels = async () => {
      const value = Number(await thumb.getAttribute('aria-valuenow'));
      return 20 * Math.log((value + 1) / 101); // the mixer's fader curve
    };
    const initial = await decibels();
    const from = await centreOfBox(thumb);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await page.mouse.move(from.x - 60, from.y, { steps: DRAG_STEPS });
    await page.mouse.up();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, FULL_LIGHT]);

    const quieter = await decibels();
    const [other, after] = await readTracks(page);
    expect(quieter).toBeLessThan(initial);
    // Ten decibels are heard as half as loud.
    expect(after.gain / before.gain).toBeCloseTo(
      2 ** ((quieter - initial) / 10),
      3,
    );
    expect(other.gain).toBe(otherBefore.gain);
  });

  test('focus ends with the press, and a right click starts none', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await openMixer(page);
    const thumb = page
      .locator('.mixer__channel')
      .first()
      .locator('[data-slot="slider-thumb"]');
    const { x, y } = await centreOfBox(thumb);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await page.mouse.up();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, FULL_LIGHT]);

    await page.mouse.click(x, y, { button: 'right' });
    await passFrames(page, 5);
    expect(await opacities(page)).toEqual([FULL_LIGHT, FULL_LIGHT]);
  });

  test('a muted track shows while it is dragged, not while it is crossed', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    await openMixer(page);
    await mute(page.locator('.mixer__channel').first());
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, 0]);

    const handles = page.locator('.channel__move');
    const muted = await centreOfBox(handles.first());
    const other = await centreOfBox(handles.last());
    await page.mouse.move(muted.x, muted.y);
    await page.mouse.down();
    await page.mouse.move(muted.x, muted.y + NUDGE_PX);
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await page.mouse.up();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, 0]);

    await page.mouse.move(other.x, other.y);
    await page.mouse.down();
    await dragTo(page, other, muted);
    await passFrames(page, 5);
    expect(await opacities(page)).toEqual([FULL_LIGHT, 0]);
    await page.mouse.up();
  });

  test('dragging a channel lifts its track, and dropping it moves it', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    const huesBefore = (await readTracks(page)).map(({ hue }) => hue);
    await openMixer(page);
    const handles = page.locator('.channel__move');
    const from = await centreOfBox(handles.first());
    const to = await centreOfBox(handles.last());
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + NUDGE_PX);
    await expect.poll(() => opacities(page)).toEqual([DIMMED, FULL_LIGHT]);
    await dragTo(page, from, to);
    await expect.poll(() => opacities(page)).toEqual([DRAG_TARGET, FULL_LIGHT]);
    await page.mouse.up();
    await expect.poll(() => opacities(page)).toEqual([FULL_LIGHT, FULL_LIGHT]);
    await expect
      .poll(async () => (await readTracks(page)).map(({ hue }) => hue))
      .toEqual([...huesBefore].reverse());
  });

  test('a track can be added and deleted, and survives a reload', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO, SHORT_AUDIO);
    const tracks = page.locator('.string-mode__track');
    expect(await readTracks(page)).toHaveLength(2);

    await page.getByTitle('Undo').click();
    await expect(tracks).toHaveCount(1);
    await expect.poll(async () => (await readTracks(page)).length).toBe(1);

    await expect.poll(() => isSaved(page)).toBe(true);
    await page.reload();
    await waitForRibbons(page, 1);
    expectNotEmpty(await pictureAt(page, 1));
  });
});

async function mute(channel: Locator): Promise<void> {
  await channel.getByTitle('On').click();
  await channel.getByTitle('Solo').click();
  await expect(channel.getByTitle('Muted')).toBeVisible();
}

type Point = { x: number; y: number };

async function dragTo(page: Page, from: Point, to: Point): Promise<void> {
  for (let step = 1; step <= DRAG_STEPS; step++) {
    const y = from.y + ((to.y - from.y) * step) / DRAG_STEPS;
    await page.mouse.move(from.x, y);
    await page.waitForTimeout(FRAME_MS); // dnd-kit needs time between moves
  }
}

test.describe('String mode: layout', () => {
  test('a drawer shrinks the stage and keeps the time', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 3);
    const stage = page.locator('.string-mode__stage');
    const open = (await stage.boundingBox())!;
    await openMixer(page);
    const sheet = (await page.locator('.bottom-sheet').boundingBox())!;
    const shrunk = (await stage.boundingBox())!;
    expect(shrunk.height).toBeLessThan(open.height);
    expect(shrunk.y + shrunk.height).toBeLessThanOrEqual(sheet.y + 1);
    await expectSharpAt(page, 3);
    expectNotEmpty(await readPicture(page));

    await page.getByTitle('Close').click();
    await expect
      .poll(async () => (await stage.boundingBox())!.height)
      .toBe(open.height);
    await expectSharpAt(page, 3);
  });

  test('turning the phone keeps the time', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 3);
    await page.setViewportSize({ width: 844, height: 390 });
    await expectSharpAt(page, 3);
    expectNotEmpty(await readPicture(page));
    expect(await phantom(page).evaluate((el) => el.scrollLeft)).toBe(600);
  });

  test('resizing while playing does not interrupt', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await playButton(page).click();
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(0.2);
    await tracePlaybackState(page);
    const before = await drawnTime(page);
    await page.setViewportSize({ width: 900, height: 600 });
    await expect.poll(() => drawnTime(page)).toBeGreaterThan(before + 0.3);
    expect(await playbackTrace(page)).toHaveLength(0);
  });

  test('fullscreen keeps the time', async ({ page }) => {
    await openWith(page, LONG_AUDIO_10S);
    await scrubTo(page, 3);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByText('Enter Full Screen').click();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(true);
    await expectSharpAt(page, 3);
  });
});

test.describe('String mode: effects', () => {
  test.beforeEach(() => test.setTimeout(120_000));

  test('the ribbons preview a slider, and keep it when released', async ({
    page,
  }) => {
    const { light, hash, hasPreview } = await openInSilence(page);
    const dry = await light();
    const dryHash = await hash();
    const isWet = () =>
      expect
        .poll(light, { timeout: ANALYSIS_TIMEOUT_MS })
        .toBeGreaterThan(dry * 1.5);

    await dragAmount(page, 'Space', [1]);
    await isWet();
    expect(await hash()).toBe(dryHash); // a preview, nothing is committed
    await page.mouse.up();
    await expect.poll(hash, { timeout: ANALYSIS_TIMEOUT_MS }).not.toBe(dryHash);
    await expect.poll(hasPreview).toBe(false);
    await isWet();

    // The next drag previews as well, and less of an effect shows as less.
    const wetHash = await hash();
    await dragAmount(page, 'Space', [0]);
    await expect
      .poll(light, { timeout: ANALYSIS_TIMEOUT_MS })
      .toBeLessThan(dry * 1.2);
    expect(await hash()).toBe(wetHash);
    await page.mouse.up();
    await expect.poll(hash, { timeout: ANALYSIS_TIMEOUT_MS }).toBe(dryHash);
    expect(await light()).toBeLessThan(dry * 1.2);
  });

  // Radix reports no change when a drag ends where it began (mawimbi#551).
  test('a drag there and back leaves no preview behind', async ({ page }) => {
    const { hash, hasPreview } = await openInSilence(page);
    const dryHash = await hash();
    await dragAmount(page, 'Space', [1, 0]);
    await expect.poll(hasPreview, { timeout: ANALYSIS_TIMEOUT_MS }).toBe(true);
    await page.mouse.up();
    await expect.poll(hasPreview).toBe(false);
    expect(await hash()).toBe(dryHash);
  });

  test('Crush makes a pure tone sharper, until it is taken back', async ({
    page,
  }) => {
    await openWith(page, LONG_AUDIO);
    const trackId = await getFirstTrackId(page);
    await waitForBackgroundAnalysis(page, trackId);
    const sharpness = async () =>
      median(
        await page.evaluate(
          (id) =>
            Array.from(
              window.__mawimbi!.trackAnalysis.getPercepts(id)!.sharpness,
            ),
          trackId,
        ),
      );
    const dry = await sharpness();
    await page.getByTitle('Show effects').click();
    const crush = page.getByRole('slider', { name: 'Crush amount' });
    await crush.press('End');
    await expect
      .poll(sharpness, { timeout: ANALYSIS_TIMEOUT_MS })
      .toBeGreaterThan(dry * 1.2);
    await crush.press('Home');
    await expect
      .poll(sharpness, { timeout: ANALYSIS_TIMEOUT_MS })
      .toBeCloseTo(dry, 6);
  });
});

test.describe('String mode: reduced motion', () => {
  test('ribbons lie level, and change with the pitch at once', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWith(
      page,
      makeWavFixture([
        { kind: 'note', seconds: 3, midis: [60], partials: [1, 0.5, 0.25] },
        { kind: 'note', seconds: 3, midis: [67], partials: [1, 0.5, 0.25] },
      ]),
    );
    const levels = async (time: number) => {
      const picture = await pictureAt(page, time);
      expectNotEmpty(picture);
      const beam = beamX(picture);
      const brightestRow = (from: number) => {
        const profile = rowProfile(picture, from, from + 20);
        return profile.indexOf(Math.max(...profile));
      };
      return [0, 0.3, 0.6, 0.9].map((share) => brightestRow(share * beam));
    };
    const spread = (rows: number[]) => Math.max(...rows) - Math.min(...rows);
    const low = await levels(2.8);
    const high = await levels(3.2);
    expect(spread(low)).toBeLessThanOrEqual(1);
    expect(spread(high)).toBeLessThanOrEqual(1);
    expect(low[0] - high[0]).toBeGreaterThan(20);

    // Within one held note nothing moves, not even the grain.
    const now = await pictureAt(page, 1);
    const later = await pictureAt(page, 2);
    let furthest = 0;
    now.luminance.forEach((value, i) => {
      furthest = Math.max(furthest, Math.abs(value - later.luminance[i]));
    });
    expect(furthest).toBeLessThanOrEqual(2);
  });
});

/**
 * A short note, and the beam in the silence after it. That is where Space, a
 * reverb, can be seen.
 */
async function openInSilence(page: Page) {
  await openWith(
    page,
    makeWavFixture([
      { kind: 'note', seconds: 1, midis: [60], partials: [1, 0.5, 0.25] },
      { kind: 'silence', seconds: 2 },
    ]),
  );
  const trackId = await getFirstTrackId(page);
  await waitForBackgroundAnalysis(page, trackId);
  await page.getByTitle('Show effects').click();
  await scrubTo(page, 1.35);
  await expectSharpAt(page, 1.35);
  return {
    /** Of the brightest point on the beam. */
    light: async () => {
      const picture = await readPicture(page);
      const beam = beamX(picture);
      return Math.max(...rowProfile(picture, beam - 1, beam + 1));
    },
    hash: () => getEffectsHash(page, trackId),
    hasPreview: () =>
      page.evaluate(
        (id) => window.__mawimbi!.previewOverlay.hasOverlay(id),
        trackId,
      ),
  };
}

/** Drags from where the thumb is to each share of the way, and holds. */
async function dragAmount(page: Page, effect: string, stops: number[]) {
  const thumb = page.getByRole('slider', { name: `${effect} amount` });
  const track = thumb.locator('xpath=../../span[@data-slot="slider-track"]');
  const from = (await thumb.boundingBox())!;
  const { x, width } = (await track.boundingBox())!;
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2, y);
  await page.mouse.down();
  for (const stop of stops) {
    await page.mouse.move(x + width * stop, y, { steps: DRAG_STEPS });
  }
}

/** Clicks until the button is disabled, which is where a click does nothing. */
async function zoomFully(page: Page, title: 'Zoom in' | 'Zoom out') {
  const button = page.getByTitle(title);
  await expect(async () => {
    await button.evaluate((el) => (el as HTMLElement).click());
    await expect(button).toBeDisabled({ timeout: FRAME_MS });
  }).toPass({ intervals: [FRAME_MS] });
}

/** Counts how often the finger lies still for as long as a seek waits. */
async function traceFingerRests(page: Page): Promise<() => Promise<number>> {
  const seekDelayMs = 200; // SCROLL_DEBOUNCE_MS in useTimelineScroll.ts
  const rests = await page.evaluateHandle((delay) => {
    const count = { value: 0 };
    let last = Infinity;
    const onTouch = () => {
      const now = performance.now();
      if (now - last >= delay) count.value += 1;
      last = now;
    };
    for (const type of ['touchstart', 'touchmove', 'touchend']) {
      document.addEventListener(type, onTouch, { capture: true });
    }
    return count;
  }, seekDelayMs);
  return () => rests.evaluate((count) => count.value);
}

/**
 * Puts a finger on the timeline and lifts it when `gesture` is over. The
 * events carry their own clock, so the speed the browser sees, and with it
 * the momentum, does not depend on how busy this machine is.
 */
async function withFinger(
  page: Page,
  gesture: (moveBy: (dx: number) => Promise<void>) => Promise<void>,
): Promise<void> {
  const box = (await phantom(page).boundingBox())!;
  const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const client = await page.context().newCDPSession(page);
  let clock = Date.now() / 1000;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd') => {
    clock += FRAME_MS / 1000;
    const touchPoints = type === 'touchEnd' ? [] : [{ ...finger }];
    return client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints,
      timestamp: clock,
    });
  };
  await send('touchStart');
  await gesture(async (dx) => {
    clock = Math.max(clock, Date.now() / 1000);
    for (let step = 1; step <= DRAG_STEPS; step++) {
      finger.x += dx / DRAG_STEPS;
      await send('touchMove');
    }
  });
  await send('touchEnd');
  await client.detach();
}

async function openMixer(page: Page): Promise<void> {
  await page.getByTitle('Show mixer').click();
  const channel = page.locator('.mixer__channel').first();
  await expect(async () => {
    const before = await channel.boundingBox();
    await page.waitForTimeout(FRAME_MS);
    expect(before).not.toBeNull();
    expect(await channel.boundingBox()).toEqual(before);
  }).toPass();
}

async function centreOfBox(locator: Locator) {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
}

/** The canvas has the size of its box, and shows this time. */
async function expectSharpAt(page: Page, time: number): Promise<void> {
  await expect
    .poll(async () => {
      const { scale } = await readStage(page);
      return page.locator('.string-mode__canvas').evaluate((element, ratio) => {
        const canvas = element as HTMLCanvasElement;
        const { width, height } = canvas.getBoundingClientRect();
        return (
          Math.abs(canvas.width - width * ratio) <= 1 &&
          Math.abs(canvas.height - height * ratio) <= 1
        );
      }, scale);
    })
    .toBe(true);
  expect(await drawnTime(page)).toBeCloseTo(time, 2);
}

/** Whether the project was written, with every track that is on the screen. */
async function isSaved(page: Page): Promise<boolean> {
  const ids = await page
    .locator('[data-track-id]')
    .evaluateAll((elements) =>
      elements.map((el) => (el as HTMLElement).dataset.trackId!),
    );
  return page.evaluate(
    (expected) =>
      new Promise<boolean>((resolve, reject) => {
        const request = indexedDB.open('mawimbi');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const rows = db
            .transaction('projects')
            .objectStore('projects')
            .getAll();
          rows.onsuccess = () => {
            db.close();
            const saved = rows.result.flatMap(
              (project: { tracks: { trackId: string }[] }) =>
                project.tracks.map((track) => track.trackId),
            );
            resolve(
              saved.length === expected.length &&
                expected.every((id) => saved.includes(id)),
            );
          };
        };
      }),
    ids,
  );
}
