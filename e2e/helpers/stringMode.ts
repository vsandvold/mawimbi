/**
 * Reads the picture that String mode draws (spec 010, "Verification").
 *
 * Every check starts from `expectStringMode`: without WebGL2 there is no
 * picture, and a test that did not ask would prove nothing.
 * A picture is only read when the stage reports that it drew it, so no reading
 * depends on how fast this machine is.
 */
import type { Page } from '@playwright/test';
import { getEngineTime } from './mawimbiBridge';
import type { FlowParams } from '../../src/features/stringmode/flowParams';
import type { PerceptualFeatures } from '../../src/features/analysis/perceptualFeatures';
import { expect } from '../fixtures';

/** Pixels per second of scrolling, before anyone zooms. */
export const DEFAULT_ZOOM = 200;

/** A project that opens in String mode. */
export const STRING_PROJECT = '/project/test-id';

const STAGE_TIMEOUT_MS = 30_000;
/** "Not empty": this many pixels brighter than this (of 255). */
const LIT_PIXELS = 200;
export const LIT_LUMINANCE = 60;

export type Picture = {
  width: number;
  height: number;
  /** One byte per device pixel, top row first. */
  luminance: Uint8Array;
  /** CSS pixels to device pixels. */
  scale: number;
  params: FlowParams;
};

export type LayerInfo = {
  kind: number;
  frames: number;
  gain: number;
  opacity: number;
  hue: number;
  startTime: number;
  lane: number;
};

export type Stage = {
  draws: number;
  time: number;
  scale: number;
  params: FlowParams;
  layers: LayerInfo[];
};

export async function expectStringMode(page: Page): Promise<void> {
  await expect(page.locator('.string-mode__canvas')).toBeVisible({
    timeout: STAGE_TIMEOUT_MS,
  });
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__mawimbi?.stringMode)), {
      timeout: STAGE_TIMEOUT_MS,
    })
    .toBe(true);
}

/** The timeline is there, in String mode, and has this many tracks. */
export async function expectTracks(
  page: Page,
  tracks = 1,
  options?: { timeout: number },
): Promise<void> {
  await expect(page.locator('.string-mode__canvas')).toBeVisible(options);
  await expect(page.locator('.string-mode__track')).toHaveCount(
    tracks,
    options,
  );
}

/** What the stage drew last, without the megabytes of the lines themselves. */
export async function readStage(page: Page): Promise<Stage> {
  return page.evaluate(() => {
    const state = window.__mawimbi!.stringMode!.getState();
    return {
      ...state,
      params: state.params!,
      layers: state.layers.map(({ line, ...layer }) => ({
        kind: layer.kind,
        frames: line.count,
        gain: layer.gain,
        opacity: layer.opacity,
        hue: layer.hue,
        startTime: layer.startTime,
        lane: layer.lane,
      })),
    };
  });
}

/** Waits until `tracks` tracks show their analysed lines, not a bare wire. */
export async function waitForRibbons(page: Page, tracks = 1): Promise<void> {
  await expectStringMode(page);
  await expect(page.locator('.string-mode__track')).toHaveCount(tracks, {
    timeout: STAGE_TIMEOUT_MS,
  });
  await expect
    .poll(
      async () => {
        const { layers } = await readStage(page);
        return layers.length >= tracks && layers.every((l) => l.frames > 2);
      },
      { timeout: STAGE_TIMEOUT_MS },
    )
    .toBe(true);
}

/** Moves the paused transport and waits for that moment to be drawn. */
export async function seekAndDraw(page: Page, time: number): Promise<void> {
  await page.evaluate((t) => window.__mawimbi!.playback.seekTo(t), time);
  // Tone keeps the position in ticks, so it comes back rounded.
  await expect
    .poll(async () => (await readStage(page)).time, {
      // Software drawing shares the machine with the transcription.
      timeout: STAGE_TIMEOUT_MS,
    })
    .toBeCloseTo(time, 6);
}

/** Scrolls there as a trackpad does, and waits for the seek to land. */
export async function scrubTo(page: Page, time: number): Promise<void> {
  const phantom = page.locator('.scrubber__phantom');
  const { position, zoom } = await phantom.evaluate((el) => ({
    position: el.scrollLeft,
    zoom:
      (el.scrollWidth - el.clientWidth) / window.__mawimbi!.playback.totalTime,
  }));
  await phantom.hover();
  await page.mouse.wheel(time * zoom - position, 0);
  // Zoomed out, a pixel is more than that.
  const precision = Math.max(0.005, 1.5 / zoom);
  const expectThere = (getTime: () => Promise<number>) =>
    expect
      .poll(async () => Math.abs((await getTime()) - time))
      .toBeLessThan(precision);
  await expectThere(() => getEngineTime(page));
  await expectThere(() => readStage(page).then((stage) => stage.time));
}

/** What each track shows, in the order of the tracks. */
export async function readTracks(page: Page): Promise<LayerInfo[]> {
  const { layers } = await readStage(page);
  // Within a track the ribbon comes last, and it carries the whole gain.
  const byLane = new Map<number, LayerInfo>();
  for (const layer of layers) {
    const known = byLane.get(layer.lane);
    if (!known || layer.gain >= known.gain) byLane.set(layer.lane, layer);
  }
  return [...byLane.values()].sort((a, b) => a.lane - b.lane);
}

/** Lets the render loop run without a blind wait. */
export async function passFrames(page: Page, frames: number): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        const step = (left: number) =>
          left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1));
        step(count);
      }),
    frames,
  );
}

export async function readPicture(page: Page): Promise<Picture> {
  const { params, scale } = await readStage(page);
  const read = await page
    .locator('.string-mode__canvas')
    .evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { width, height } = canvas;
      const copy = new OffscreenCanvas(width, height).getContext('2d')!;
      copy.drawImage(canvas, 0, 0);
      const { data } = copy.getImageData(0, 0, width, height);
      let binary = '';
      for (let row = 0; row < height; row++) {
        const bytes = new Uint8Array(width);
        for (let x = 0; x < width; x++) {
          const i = (row * width + x) * 4;
          bytes[x] =
            0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
        binary += String.fromCharCode(...bytes);
      }
      return { width, height, base64: btoa(binary) };
    });
  return {
    width: read.width,
    height: read.height,
    luminance: new Uint8Array(Buffer.from(read.base64, 'base64')),
    scale,
    params,
  };
}

export async function pictureAt(page: Page, time: number): Promise<Picture> {
  await seekAndDraw(page, time);
  return readPicture(page);
}

export function countLit(
  picture: Picture,
  fromX = 0,
  toX = picture.width,
): number {
  let lit = 0;
  for (let y = 0; y < picture.height; y++) {
    for (let x = Math.max(0, Math.round(fromX)); x < toX; x++) {
      if (picture.luminance[y * picture.width + x] > LIT_LUMINANCE) lit++;
    }
  }
  return lit;
}

export function expectNotEmpty(picture: Picture): void {
  expect(countLit(picture)).toBeGreaterThanOrEqual(LIT_PIXELS);
}

/** Where the beam stands, in device pixels. */
export const beamX = ({ width, params }: Picture) => width * params.now;

/**
 * How much of the change between two frames one sideways slide explains, from
 * 0 (nothing travels) to 1 (the picture scrolls). Spec 010, "Verification".
 */
export function slideShare(
  a: Picture,
  b: Picture,
  fromX: number,
  toX: number,
): number {
  let both = 0;
  let horizontal = 0;
  let change = 0;
  const { width, height } = a;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = Math.ceil(fromX) + 1; x < Math.floor(toX) - 1; x++) {
      const slope = (p: Picture) =>
        (p.luminance[row + x + 1] - p.luminance[row + x - 1]) / 2;
      const gx = (slope(a) + slope(b)) / 2;
      const gt = b.luminance[row + x] - a.luminance[row + x];
      both += gx * gt;
      horizontal += gx * gx;
      change += gt * gt;
    }
  }
  if (horizontal === 0 || change === 0) return 0;
  return both ** 2 / (horizontal * change);
}

/**
 * Light of each row in a band of columns, minus the darkest of the rows, so
 * that a uniform haze does not count.
 */
export function rowProfile(
  picture: Picture,
  fromX: number,
  toX: number,
): number[] {
  const { width, height, luminance } = picture;
  const from = Math.max(0, Math.round(fromX));
  const to = Math.min(width, Math.max(from + 1, Math.round(toX)));
  return Array.from({ length: height }, (_, y) => {
    let sum = 0;
    for (let x = from; x < to; x++) sum += luminance[y * width + x];
    return sum / (to - from);
  });
}

/** Centre of the light in a profile, in device pixels from the top. */
export function centreOf(profile: number[]): number {
  const peak = Math.max(...profile);
  // The bright part alone. The faint rest is glow and the beam's own line.
  const floor = peak / 2;
  let weight = 0;
  let moment = 0;
  profile.forEach((value, y) => {
    const above = Math.max(0, value - floor);
    weight += above;
    moment += above * y;
  });
  return moment / weight;
}

const PERCEPTS_STORE = 'percepts';
const PROJECTS_STORE = 'projects';

/**
 * Replaces what the analysis heard and restores the project from it, so the
 * sound takes the same way to the screen as any stored one. The recording then
 * counts as long as that, because only what is played of it is drawn. The page
 * must not have been opened with a project that is still being analysed.
 */
export async function restoreWithPercepts(
  page: Page,
  trackId: string,
  percepts: PerceptualFeatures,
): Promise<void> {
  const fields = Object.entries(percepts).map(([key, value]) =>
    value instanceof Float32Array
      ? { key, base64: Buffer.from(value.buffer).toString('base64') }
      : { key, value },
  );
  await expect
    .poll(() => hasStoredPercepts(page, trackId), { timeout: STAGE_TIMEOUT_MS })
    .toBe(true);
  await page.evaluate(
    ([id, store, projectsStore, entries, duration]) =>
      new Promise<void>((resolve, reject) => {
        const features = Object.fromEntries(
          entries.map(({ key, value, base64 }) => {
            if (base64 === undefined) return [key, value];
            const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
            return [key, new Float32Array(bytes.buffer)];
          }),
        );
        const request = indexedDB.open('mawimbi');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction([store, projectsStore], 'readwrite');
          const projects = tx.objectStore(projectsStore).openCursor();
          projects.onsuccess = () => {
            const cursor = projects.result;
            if (!cursor) return;
            const tracks = cursor.value.tracks.map(
              (track: { trackId: string }) =>
                track.trackId === id ? { ...track, duration } : track,
            );
            cursor.update({ ...cursor.value, tracks });
            cursor.continue();
          };
          const rows = tx.objectStore(store);
          const row = rows.get(id);
          row.onsuccess = () => rows.put({ ...row.result, features });
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    [
      trackId,
      PERCEPTS_STORE,
      PROJECTS_STORE,
      fields as { key: string; value?: number; base64?: string }[],
      percepts.count * percepts.hop,
    ] as const,
  );
  await page.reload();
  await expectStringMode(page);
  await expect
    .poll(async () => (await readStage(page)).layers[0]?.frames, {
      timeout: STAGE_TIMEOUT_MS,
    })
    .toBe(percepts.count);
}

function hasStoredPercepts(page: Page, trackId: string): Promise<boolean> {
  return page.evaluate(
    ([id, store]) =>
      new Promise<boolean>((resolve, reject) => {
        const request = indexedDB.open('mawimbi');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const row = db.transaction(store).objectStore(store).get(id);
          row.onsuccess = () => {
            db.close();
            resolve(Boolean(row.result));
          };
        };
      }),
    [trackId, PERCEPTS_STORE] as const,
  );
}

export const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Every canvas on the page, except the strip that shows while scrubbing. */
export const pictureCanvases = (page: Page) =>
  page.locator('canvas:not(.overview-strip__tracks)');

/** To any zoom, also where buttons do not stop. */
export async function setZoom(
  page: Page,
  pixelsPerSecond: number,
): Promise<void> {
  await page.evaluate(async (value) => {
    const modulePath = '/src/features/timeline/zoomSignals.ts';
    const zoom: typeof import('../../src/features/timeline/zoomSignals') =
      await import(/* @vite-ignore */ modulePath);
    zoom.setZoom(value);
  }, pixelsPerSecond);
  await passFrames(page, 3);
}

export function readZoom(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const modulePath = '/src/features/timeline/zoomSignals.ts';
    const zoom: typeof import('../../src/features/timeline/zoomSignals') =
      await import(/* @vite-ignore */ modulePath);
    return zoom.getPixelsPerSecond();
  });
}

/** Right of the beam while a drawer is open. */
export const trackSwitcher = (page: Page) =>
  page.getByRole('group', { name: 'Track', exact: true });

/** By its buttons. At either end, nothing happens. */
export async function stepTrack(
  page: Page,
  direction: 'up' | 'down',
): Promise<void> {
  const title = direction === 'up' ? 'Track above' : 'Track below';
  const button = trackSwitcher(page).getByTitle(title);
  if (await button.isEnabled()) await button.click();
}

/** By its id, or 'mix'. */
export async function expectTrackInFocus(
  page: Page,
  stop: string,
): Promise<void> {
  await expect(trackSwitcher(page)).toHaveAttribute('data-stop', stop);
}
