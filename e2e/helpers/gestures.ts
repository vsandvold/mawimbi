/**
 * Shared CDP touch-gesture helpers for e2e specs that exercise the
 * timeline's touch paths. Playwright's mouse API cannot drive touch input
 * (CLAUDE.md, "Touch gestures"), so these dispatch raw CDP touch events at
 * `.scrubber__phantom`, the overlay that captures all scroll interactions.
 */
import type { CDPSession, Page } from '@playwright/test';

const GESTURE_STEP_MS = 20;
const SWIPE_STEPS = 5;
const PINCH_STEPS = 10;
const PINCH_INITIAL_HALF_DISTANCE_PX = 40;

type TouchPoint = { x: number; y: number };

const getPhantomCenter = (page: Page) => getPhantomPoint(page, 0.5);

async function getPhantomPoint(page: Page, at: number): Promise<TouchPoint> {
  const box = await page.locator('.scrubber__phantom').boundingBox();
  if (!box) throw new Error('Phantom scroller not visible');
  return {
    x: Math.round(box.x + box.width * at),
    y: Math.round(box.y + box.height / 2),
  };
}

/**
 * Opens a CDP session for `dispatch` to send touch events on, guaranteeing
 * `detach()` runs even if a dispatch throws (e.g. the page navigates
 * mid-gesture) — otherwise the debugger session leaks for the rest of the
 * test run.
 */
async function withTouchSession(
  page: Page,
  dispatch: (client: CDPSession) => Promise<void>,
): Promise<void> {
  const client = await page.context().newCDPSession(page);
  try {
    await dispatch(client);
  } finally {
    await client.detach();
  }
}

/**
 * Taps the timeline: a touchstart held for `holdMs` then a touchend, with no
 * movement in between. Mirrors a real finger tap, including the dwell time
 * that a resting finger leaves on the phantom before lifting.
 */
export async function touchTap(page: Page, holdMs: number): Promise<void> {
  const point = await getPhantomCenter(page);

  await withTouchSession(page, async (client) => {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point],
    });
    await page.waitForTimeout(holdMs);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  });
}

/**
 * Shared touchStart/stepped-touchMove/touchEnd sequence for a single-finger
 * swipe along one axis, from the phantom's center offset by `delta` along
 * that axis. `swipeTimeline`/`swipeTimelineHorizontal` below are thin,
 * axis-specific wrappers so call sites keep a plain `(page, delta)` shape.
 */
type AxisOptions = {
  /** Where along the width it begins, as a share. */
  at?: number;
  beforeRelease?: () => Promise<void>;
};

async function swipeTimelineAxis(
  page: Page,
  axis: 'x' | 'y',
  delta: number,
  { at = 0.5, beforeRelease }: AxisOptions = {},
): Promise<void> {
  const start = await getPhantomPoint(page, at);
  const end = { ...start, [axis]: start[axis] - delta };

  await withTouchSession(page, async (client) => {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [start],
    });

    for (let i = 1; i <= SWIPE_STEPS; i++) {
      const current = {
        ...start,
        [axis]: Math.round(
          start[axis] + ((end[axis] - start[axis]) * i) / SWIPE_STEPS,
        ),
      };
      await page.waitForTimeout(GESTURE_STEP_MS);
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [current],
      });
    }

    await beforeRelease?.();
    await page.waitForTimeout(GESTURE_STEP_MS);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  });
}

/** Shares of the width: well right of the beam, and well left of it. */
const SWIPE_AT = { right: 0.85, left: 0.4 };

type SwipeOptions = {
  side?: keyof typeof SWIPE_AT;
  /** Holds the finger still before it lifts, so that it is no flick. */
  beforeRelease?: () => Promise<void>;
};

/**
 * Simulates a vertical touch-swipe, across time. Right of the beam it changes
 * the track in focus, left of it nothing. Positive `deltaY` moves the finger
 * up.
 */
export async function swipeTimeline(
  page: Page,
  deltaY: number,
  { side = 'right', beforeRelease }: SwipeOptions = {},
): Promise<void> {
  await swipeTimelineAxis(page, 'y', deltaY, {
    at: SWIPE_AT[side],
    beforeRelease,
  });
}

/**
 * Simulates a horizontal touch-swipe, which scrubs. Positive `deltaX` moves
 * the finger to the left, to a later time.
 */
export async function swipeTimelineHorizontal(
  page: Page,
  deltaX: number,
): Promise<void> {
  await swipeTimelineAxis(page, 'x', deltaX);
}

/**
 * Simulates a two-finger pinch on the timeline, moving both touch points
 * apart (scale > 1) or together (scale < 1) from an initial separation
 * around the phantom's center — mirroring `useTimelineZoom`'s
 * distance-ratio zoom calculation.
 *
 * Landed alongside the other gesture helpers per issue #473 (spec 002
 * milestone 1) even though no spec exercises it yet — milestone 4 (pinch
 * integration) is the first consumer, and keeping all gesture plumbing in
 * one place avoids re-deriving the CDP two-touch-point shape later.
 */
export async function pinchTimeline(page: Page, scale: number): Promise<void> {
  const { x, y: centerY } = await getPhantomCenter(page);
  const startHalfDistance = PINCH_INITIAL_HALF_DISTANCE_PX;
  const endHalfDistance = startHalfDistance * scale;

  await withTouchSession(page, async (client) => {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x, y: centerY - startHalfDistance },
        { x, y: centerY + startHalfDistance },
      ],
    });

    for (let i = 1; i <= PINCH_STEPS; i++) {
      const halfDistance =
        startHalfDistance +
        ((endHalfDistance - startHalfDistance) * i) / PINCH_STEPS;
      await page.waitForTimeout(GESTURE_STEP_MS);
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x, y: centerY - halfDistance },
          { x, y: centerY + halfDistance },
        ],
      });
    }

    await page.waitForTimeout(GESTURE_STEP_MS);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  });
}

export type Touches = {
  /** Puts the fingers here, as many as there are points. */
  put: (...points: TouchPoint[]) => Promise<void>;
  /** Moves them there in steps, and leaves them down. */
  slideTo: (...points: TouchPoint[]) => Promise<void>;
  /**
   * Moves there and lets go in one go. The events carry their own clock, so
   * the speed that the page sees does not depend on how busy this machine is.
   */
  flickTo: (...points: TouchPoint[]) => Promise<void>;
  lift: () => Promise<void>;
  /** What a call or a system gesture does. */
  cancel: () => Promise<void>;
};

/**
 * Any gesture out of its parts: a hold that becomes a drag, or a second finger
 * that joins (spec 014). Points are shares of the timeline's width and height.
 */
export async function touchTimeline(
  page: Page,
  gesture: (touches: Touches) => Promise<void>,
): Promise<void> {
  const box = await page.locator('.scrubber__phantom').boundingBox();
  if (!box) throw new Error('Phantom scroller not visible');
  const toPage = ({ x, y }: TouchPoint) => ({
    x: Math.round(box.x + box.width * x),
    y: Math.round(box.y + box.height * y),
  });
  let current: TouchPoint[] = [];

  await withTouchSession(page, async (client) => {
    const send = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      points: TouchPoint[],
      timestamp?: number,
    ) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        timestamp,
        touchPoints: points.map(toPage),
      });
    const stepsTo = function* (points: TouchPoint[]) {
      const from = current;
      for (let step = 1; step <= SWIPE_STEPS; step++) {
        const share = step / SWIPE_STEPS;
        current = points.map(({ x, y }, i) => ({
          x: from[i].x + (x - from[i].x) * share,
          y: from[i].y + (y - from[i].y) * share,
        }));
        yield current;
      }
    };
    await gesture({
      put: async (...points) => {
        current = points;
        await send('touchStart', points);
      },
      slideTo: async (...points) => {
        for (const step of stepsTo(points)) {
          await page.waitForTimeout(GESTURE_STEP_MS);
          await send('touchMove', step);
        }
      },
      flickTo: async (...points) => {
        let clock = Date.now() / 1000;
        const tick = () => (clock += GESTURE_STEP_MS / 1000);
        for (const step of stepsTo(points)) {
          await send('touchMove', step, tick());
        }
        await send('touchEnd', [], tick());
      },
      lift: () => send('touchEnd', []),
      cancel: () => send('touchCancel', []),
    });
  });
}
