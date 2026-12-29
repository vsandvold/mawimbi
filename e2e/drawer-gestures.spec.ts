/**
 * The gestures of the timeline belong to the open drawer (spec 014, goals 1, 6
 * and 7). Which touch means what is held in `timelineGesture.test.ts`. What is
 * checked here is that real touches arrive, and what stays as it was.
 */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO_10S,
  pinchTimeline,
  swipeTimeline,
  test,
  touchTap,
  touchTimeline,
} from './fixtures';
import { getEngineTime } from './helpers/mawimbiBridge';
import { seedProject } from './helpers/seedProject';
import {
  DEFAULT_ZOOM,
  expectTracks,
  passFrames,
  readStage,
  scrubTo,
  waitForRibbons,
} from './helpers/stringMode';

const PROJECT = { id: 'drawer-gestures', title: 'Drawer gestures' };
const DRAWERS = { effects: 'Show effects', edit: 'Edit notes' };
const FULL_LIGHT = 0.9;
const START_S = 4;
const HOLD_MS = 600;
const TAP_MS = 60;
const SWIPE_PX = 200;
/** What the browser waits for before it takes a movement for a scroll. */
const SLOP_PX = 20;

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

/** Three tracks, drawn without a graphics card: CI takes twice as long as here. */
const TIMEOUT_MS = 60_000;

test.beforeEach(async ({ page }) => {
  test.setTimeout(TIMEOUT_MS);
  await seedProject(page, {
    ...PROJECT,
    tracks: [0, 1, 2].map(() => ({ file: LONG_AUDIO_10S, duration: 10 })),
  });
  await page.goto(`/project/${PROJECT.id}`);
  await expectTracks(page, 3);
  await dismissFullscreenOverlay(page);
  await waitForRibbons(page, 3);
  await scrubTo(page, START_S);
});

test('without a drawer, a swipe across time and a hold change nothing', async ({
  page,
}) => {
  await expect(page.locator('.track-switcher')).toHaveCount(0);
  const before = await readView(page);

  let duringSwipe: number[] = [];
  await swipeTimeline(page, -SWIPE_PX, {
    beforeRelease: async () => {
      await passFrames(page, 5);
      duringSwipe = await readOpacities(page);
    },
  });
  expect(duringSwipe).toEqual([FULL_LIGHT, FULL_LIGHT, FULL_LIGHT]);
  await touchTimeline(page, async ({ put, slideTo, lift }) => {
    await put({ x: 0.3, y: 0.5 });
    await page.waitForTimeout(HOLD_MS);
    await slideTo({ x: 0.3, y: 0.2 });
    await lift();
  });
  await passFrames(page, 5);
  expect(await readView(page)).toEqual(before);
  await expect(page.getByTitle('Play')).toBeVisible();

  // The track is still the newest: only the others can be gone to.
  await page.getByTitle(DRAWERS.edit).click();
  await expect(page.getByTitle('Track above')).toBeDisabled();
});

test('the zoom and the position stay when drawers and playback change', async ({
  page,
}) => {
  await pinchTimeline(page, 0.5);
  await expect.poll(() => readZoom(page)).toBeLessThan(DEFAULT_ZOOM * 0.7);
  const zoom = await readZoom(page);
  const time = await getEngineTime(page);

  for (const title of Object.values(DRAWERS)) {
    await page.getByTitle(title).click();
    await expect(page.locator('.track-switcher')).toBeVisible();
    expect(await readZoom(page)).toBe(zoom);
    expect((await readStage(page)).time).toBeCloseTo(time, 2);
    await page.getByTitle('Close').click();
    await expect(page.locator('.track-switcher')).toHaveCount(0);
    expect(await readZoom(page)).toBe(zoom);
    expect((await readStage(page)).time).toBeCloseTo(time, 2);
  }

  await touchTap(page, TAP_MS);
  await expect(page.getByTitle('Pause')).toBeVisible();
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(time + 0.3);
  expect(await readZoom(page)).toBe(zoom);
  await touchTap(page, TAP_MS);
  await expect(page.getByTitle('Play')).toBeVisible();
  expect(await readZoom(page)).toBe(zoom);
});

for (const [drawer, title] of Object.entries(DRAWERS)) {
  // Several short tests, because each gesture takes seconds where the picture is
  // drawn without a graphics card, and all of them together took more than 30.
  test(`with ${drawer} open, swipes go down to the mix and back up`, async ({
    page,
  }) => {
    await page.getByTitle(title).click();
    await expectFocus(page, 'track-2');
    for (const track of ['track-1', 'track-0', 'mix', 'mix']) {
      await swipeTimeline(page, -SWIPE_PX / 2);
      await expectFocus(page, track);
    }
    await swipeTimeline(page, SWIPE_PX / 2);
    await expectFocus(page, 'track-0');
    expect(await getEngineTime(page)).toBeCloseTo(START_S, 2);
  });

  test(`with ${drawer} open, a short swipe or one left of the beam changes no track`, async ({
    page,
  }) => {
    await page.getByTitle(title).click();
    await swipeTimeline(page, -SWIPE_PX / 2);
    await expectFocus(page, 'track-1');
    // Slow, and not far enough.
    await swipeTimeline(page, SWIPE_PX / 8, {
      beforeRelease: () => page.waitForTimeout(400),
    });
    await expectFocus(page, 'track-1');
    await swipeTimeline(page, SWIPE_PX / 2, { side: 'left' });
    await expectFocus(page, 'track-1');
    await swipeTimeline(page, SWIPE_PX / 2);
    await expectFocus(page, 'track-2');
    expect(await getEngineTime(page)).toBeCloseTo(START_S, 2);
  });

  test(`with ${drawer} open, a drag scrolls as far as without`, async ({
    page,
  }) => {
    const withoutDrawer = await dragLater(page);
    await scrubTo(page, START_S);
    await page.getByTitle(title).click();
    await expect(page.locator('.overview-strip')).toHaveCSS('opacity', '1');
    const withDrawer = await dragLater(page);
    const difference = Math.abs(withDrawer - withoutDrawer) * DEFAULT_ZOOM;
    expect(difference).toBeLessThanOrEqual(SLOP_PX);
  });

  test(`with ${drawer} open, pinch and tap do what they always do`, async ({
    page,
  }) => {
    await page.getByTitle(title).click();
    const time = await getEngineTime(page);
    await pinchTimeline(page, 1.5);
    await expect.poll(() => readZoom(page)).toBeGreaterThan(DEFAULT_ZOOM * 1.3);
    expect(await getEngineTime(page)).toBeCloseTo(time, 2);

    await touchTap(page, TAP_MS);
    await expect(page.getByTitle('Pause')).toBeVisible();
    await touchTap(page, TAP_MS);
    await expect(page.getByTitle('Play')).toBeVisible();
  });
}

test('with a drawer open, the timeline glides on after a flick', async ({
  page,
}) => {
  await page.getByTitle(DRAWERS.edit).click();
  await touchTimeline(page, async ({ put, flickTo }) => {
    await put({ x: 0.6, y: 0.5 });
    await flickTo({ x: 0.2, y: 0.5 });
  });
  const dragged = (0.4 * 360) / DEFAULT_ZOOM;
  await expect
    .poll(() => getEngineTime(page))
    .toBeGreaterThan(START_S + dragged + 0.05);
  const { time } = await readStage(page);
  expect(time).toBeCloseTo(await getEngineTime(page), 1);
});

test('a swipe that the system takes away leaves the track', async ({
  page,
}) => {
  await page.getByTitle(DRAWERS.effects).click();
  await touchTimeline(page, async ({ put, slideTo, cancel }) => {
    await put({ x: 0.9, y: 0.3 });
    await slideTo({ x: 0.9, y: 0.9 });
    await cancel();
  });
  await expectFocus(page, 'track-2');
  await swipeTimeline(page, -SWIPE_PX / 2); // and the next one works
  await expectFocus(page, 'track-1');
});

/** Drags and rests before letting go. Returns by how many seconds it moved. */
async function dragLater(page: Page): Promise<number> {
  await touchTimeline(page, async ({ put, slideTo, lift }) => {
    await put({ x: 0.7, y: 0.5 });
    await slideTo({ x: 0.2, y: 0.5 });
    await page.waitForTimeout(400);
    await lift();
  });
  await expect.poll(() => getEngineTime(page)).toBeGreaterThan(START_S + 0.5);
  return (await getEngineTime(page)) - START_S;
}

async function readZoom(page: Page): Promise<number> {
  const { travel } = (await readStage(page)).params;
  return DEFAULT_ZOOM * (0.5 / travel) ** 2; // atZoom, solved for the zoom
}

async function readOpacities(page: Page): Promise<number[]> {
  const { layers } = await readStage(page);
  return [0, 1, 2].map(
    (lane) => layers.find((layer) => layer.lane === lane)!.opacity,
  );
}

async function readView(page: Page) {
  const clips = await page.evaluate(() =>
    window.__mawimbi!.project!.getState().tracks.map(({ clips }) => clips),
  );
  return {
    clips,
    zoom: await readZoom(page),
    time: await getEngineTime(page),
    opacities: await readOpacities(page),
  };
}

async function expectFocus(page: Page, trackId: string): Promise<void> {
  await expect(page.locator('.track-switcher__dot--current')).toHaveAttribute(
    'data-dot-of',
    trackId,
  );
}
