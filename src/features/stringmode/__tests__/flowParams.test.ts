import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PIXELS_PER_SECOND,
  MAX_PIXELS_PER_SECOND,
} from '../../timeline/zoomSignals';
import {
  atZoom,
  findZoomFor,
  historyAt,
  historyOf,
  lookBack,
  reducedMotion,
  STRING_MODE,
  zoomForHistory,
} from '../flowParams';

const PHONE = 390;
const DESKTOP = 1280;
const HOUR_PPS = 0.08;

const closeUp = (pixelsPerSecond: number) =>
  atZoom(STRING_MODE, pixelsPerSecond / DEFAULT_PIXELS_PER_SECOND);
const shown = (pixelsPerSecond: number, width = PHONE) =>
  lookBack(closeUp(pixelsPerSecond), pixelsPerSecond, width);
/** From the closest zoom to an hour in view. */
const ZOOMS = Array.from(
  { length: 2000 },
  (_, i) =>
    MAX_PIXELS_PER_SECOND * (HOUR_PPS / MAX_PIXELS_PER_SECOND) ** (i / 1999),
);

describe('lookBack', () => {
  it('leaves the picture alone from the default zoom inwards', () => {
    for (const zoom of ZOOMS.filter((z) => z >= DEFAULT_PIXELS_PER_SECOND)) {
      const params = closeUp(zoom);
      expect(lookBack(params, zoom, PHONE)).toBe(params);
    }
    const settled = closeUp(DEFAULT_PIXELS_PER_SECOND);
    expect(shown(DEFAULT_PIXELS_PER_SECOND)).toEqual(settled);
  });

  it.each([PHONE, DESKTOP])(
    'shows more history the further out, without a jump (%i px)',
    (width) => {
      const histories = ZOOMS.map((zoom) => historyOf(shown(zoom, width)));
      for (let i = 1; i < histories.length; i++) {
        const growth = histories[i] / histories[i - 1];
        expect(growth).toBeGreaterThan(1);
        expect(growth).toBeLessThan(1.05); // zoom changes by 0.5 % a step
      }
    },
  );

  it.each([PHONE, DESKTOP])(
    'moves a pixel per pixel of the finger far out (%i px)',
    (width) => {
      for (const zoom of [50, 10, 1]) {
        const pixels = STRING_MODE.now * width;
        expect(historyOf(shown(zoom, width))).toBeCloseTo(pixels / zoom, 5);
      }
    },
  );

  it('finds the zoom that shows a whole song', () => {
    const zoom = zoomForHistory(600, PHONE);
    expect(historyOf(shown(zoom))).toBeCloseTo(600, 3);
  });

  it('lets go of what describes the present', () => {
    const near = shown(150);
    expect(historyOf(near)).toBeLessThan(1.5);
    expect(near).toEqual({ ...closeUp(150), travel: near.travel });

    const far = shown(10);
    expect(far.lookingBack).toBe(1);
    for (const key of ['pulse', 'flare', 'echo', 'surface'] as const) {
      expect(far[key]).toBe(0);
    }
  });

  it('starts from no history at all with reduced motion', () => {
    const still = (zoom: number) =>
      lookBack(reducedMotion(closeUp(zoom)), zoom, PHONE);
    expect(historyOf(still(200))).toBe(0);
    expect(historyOf(still(199))).toBeLessThan(0.01);
    expect(historyOf(still(10))).toBeCloseTo(historyOf(shown(10)));
  });
});

describe('findZoomFor', () => {
  it.each([
    [PHONE, false],
    [DESKTOP, false],
    [PHONE, true],
  ])('finds what shows a part in %i px (reduced: %s)', (width, isReduced) => {
    for (const seconds of [0.5, 0.75, 1.6, 8, 60, 600]) {
      const zoom = findZoomFor(seconds, width, isReduced);
      expect(historyAt(zoom, width, isReduced)).toBeCloseTo(seconds, 2);
    }
  });

  it('ends at the closest zoom for what is shorter than any view', () => {
    expect(findZoomFor(0.1, PHONE, false)).toBe(MAX_PIXELS_PER_SECOND);
  });
});
