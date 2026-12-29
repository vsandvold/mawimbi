import { describe, expect, it } from 'vitest';
import { faderGain, oklchToRgb, trackHue } from '../trackLook';

describe('faderGain', () => {
  it('is 1 where fader and normalization cancel out', () => {
    expect(faderGain(100, 0)).toBe(1);
    expect(faderGain(50, -20 * Math.log(51 / 101))).toBeCloseTo(1);
  });

  it('doubles with ten decibels', () => {
    expect(faderGain(100, 10)).toBeCloseTo(2);
    expect(faderGain(100, -10)).toBeCloseTo(0.5);
  });
});

describe('trackHue', () => {
  // Reference values from the CSS Color 4 definition of oklch().
  it.each([
    [{ r: 255, g: 0, b: 0 }, 29.23],
    [{ r: 0, g: 255, b: 0 }, 142.5],
    [{ r: 0, g: 0, b: 255 }, 264.05],
  ])('of %o is %d degrees', (color, degrees) => {
    expect(trackHue(color)).toBeCloseTo(degrees, 1);
  });
});

describe('oklchToRgb', () => {
  it('is the way back from the hue', () => {
    const [r, g, b] = oklchToRgb(0.628, 0.2577, 29.23); // red
    expect(r).toBeCloseTo(1, 2);
    expect(g).toBeCloseTo(0, 1);
    expect(b).toBeCloseTo(0, 1);
  });

  it('is grey without chroma', () => {
    const [r, g, b] = oklchToRgb(0.3, 0, 200);
    expect(g).toBeCloseTo(r, 4);
    expect(b).toBeCloseTo(r, 4);
  });
});
