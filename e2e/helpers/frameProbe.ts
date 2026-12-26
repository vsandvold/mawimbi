/**
 * Measures what each frame asks of the main thread, and counts what must not
 * happen while String mode plays. Installed before the app, which is not
 * aware of it.
 */
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';

export type ProbedFrame = {
  /** Script of all animation frame callbacks, the app's whole frame. */
  scriptMs: number;
  draws: number;
  uploadedBytes: number;
};

export type Probe = {
  frames: ProbedFrame[];
  /** React commits. */
  commits: number;
  /** Bitmaps drawn into 2D canvases on the page: the runway's tiles. */
  tileDraws: number;
};

declare global {
  interface Window {
    __frameProbe: Probe & { isOn: boolean; allCommits: number };
  }
}

export async function installFrameProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe = {
      frames: [] as {
        scriptMs: number;
        draws: number;
        uploadedBytes: number;
      }[],
      commits: 0,
      tileDraws: 0,
      allCommits: 0,
      isOn: false,
    };
    window.__frameProbe = probe;

    let current = -1;
    let seen = { draws: 0, uploadedBytes: 0 };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      request((timestamp) => {
        const start = performance.now();
        callback(timestamp);
        const scriptMs = performance.now() - start;
        const { draws, uploadedBytes } = window.__glCounters;
        const change = {
          draws: draws - seen.draws,
          uploadedBytes: uploadedBytes - seen.uploadedBytes,
        };
        seen = { draws, uploadedBytes };
        if (!probe.isOn) return;
        // All callbacks of one frame get the same time.
        if (timestamp !== current) {
          probe.frames.push({ scriptMs: 0, draws: 0, uploadedBytes: 0 });
          current = timestamp;
        }
        const frame = probe.frames[probe.frames.length - 1];
        frame.scriptMs += scriptMs;
        frame.draws += change.draws;
        frame.uploadedBytes += change.uploadedBytes;
      });

    // React reports to its devtools if there are any.
    Object.assign(window, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
        renderers: new Map(),
        supportsFiber: true,
        inject: () => 1,
        onCommitFiberRoot: () => {
          probe.allCommits++;
          if (probe.isOn) probe.commits++;
        },
        onCommitFiberUnmount: () => {},
        onScheduleFiberRoot: () => {},
        onPostCommitFiberRoot: () => {},
      },
    });

    const proto = CanvasRenderingContext2D.prototype;
    const drawImage = proto.drawImage;
    proto.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      if (probe.isOn && this.canvas.isConnected) probe.tileDraws++;
      return (drawImage as (...a: unknown[]) => void).apply(this, args);
    } as typeof drawImage;
  });
}

export async function startFrameProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = window.__frameProbe;
    Object.assign(probe, { frames: [], commits: 0, tileDraws: 0, isOn: true });
  });
}

export const countProbedFrames = (page: Page): Promise<number> =>
  page.evaluate(() => window.__frameProbe.frames.length);

export async function stopFrameProbe(page: Page): Promise<Probe> {
  return page.evaluate(() => {
    const { frames, commits, tileDraws } = window.__frameProbe;
    window.__frameProbe.isOn = false;
    return { frames, commits, tileDraws };
  });
}

const QUIET_MS = 2000;

/** Until a restored project has nothing left to load, render or upload. */
export async function waitForQuiet(page: Page): Promise<void> {
  const activity = () =>
    page.evaluate(
      () => window.__frameProbe.allCommits + window.__glCounters.uploads,
    );
  await expect(async () => {
    const before = await activity();
    await page.waitForTimeout(QUIET_MS);
    expect(await activity()).toBe(before);
  }).toPass();
}
