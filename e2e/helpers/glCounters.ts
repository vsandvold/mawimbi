/**
 * Counts what the page asks of the GPU, by wrapping WebGL2's own methods
 * before the app starts. It needs no cooperation from the code it measures.
 */
import type { Page } from '@playwright/test';

export type GlCounters = {
  draws: number;
  uploads: number;
  uploadedBytes: number;
  /** Bytes of the largest float texture that was allocated. */
  textureBytes: number;
  /** Draw calls are counted, but not carried out. See `skipDrawing`. */
  isSkipping: boolean;
};

declare global {
  interface Window {
    __glCounters: GlCounters;
  }
}

export async function installGlCounters(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const BYTES_PER_TEXEL = 16; // RGBA32F
    const counters = {
      draws: 0,
      uploads: 0,
      uploadedBytes: 0,
      textureBytes: 0,
      isSkipping: false,
    };
    window.__glCounters = counters;
    const proto = WebGL2RenderingContext.prototype;
    const sizeOf = (args: unknown[]) =>
      args.reduce<number>(
        (sum, arg) => sum + (ArrayBuffer.isView(arg) ? arg.byteLength : 0),
        0,
      );
    const isStage = (gl: WebGL2RenderingContext) =>
      gl.canvas instanceof HTMLCanvasElement && gl.canvas.isConnected;
    const wrap = (
      name: string,
      count: (args: unknown[]) => void,
      isDrawing = false,
    ) => {
      const methods = proto as unknown as Record<
        string,
        (...args: unknown[]) => unknown
      >;
      const original = methods[name];
      methods[name] = function (this: WebGL2RenderingContext, ...args) {
        if (isStage(this)) {
          count(args);
          if (isDrawing && counters.isSkipping) return undefined;
        }
        return original.apply(this, args);
      };
    };
    for (const name of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ]) {
      wrap(name, () => counters.draws++, true);
    }
    // The array handed over is the whole line; only a part of it is sent.
    wrap('texSubImage2D', (args) => {
      const [width, height] = [args[4] as number, args[5] as number];
      counters.uploads++;
      counters.uploadedBytes += width * height * BYTES_PER_TEXEL;
    });
    for (const name of ['bufferData', 'bufferSubData']) {
      wrap(name, (args) => {
        counters.uploads++;
        counters.uploadedBytes += sizeOf(args);
      });
    }
    wrap('texImage2D', (args) => {
      const [width, height] = [args[3] as number, args[4] as number];
      const bytes = width * height * BYTES_PER_TEXEL;
      counters.textureBytes = Math.max(counters.textureBytes, bytes);
    });
  });
}

export const readGlCounters = (page: Page): Promise<GlCounters> =>
  page.evaluate(() => ({ ...window.__glCounters }));

/**
 * Leaves out what the graphics chip would do. In software that takes up to a
 * second per frame, and whatever the app spreads over frames then piles up.
 * All the script still runs, at the frame rate it was made for.
 */
export async function skipDrawing(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__glCounters.isSkipping = true;
  });
}
