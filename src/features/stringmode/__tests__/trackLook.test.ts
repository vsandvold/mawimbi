import { describe, expect, it } from 'vitest';
import { FlowLook } from '../FlowLook';
import { STRING_MODE } from '../flowParams';
import { faderGain, trackHue } from '../trackLook';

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

describe('FlowLook', () => {
  const DEFAULT_ZOOM = 200;

  it('equals the settled look at the default zoom', () => {
    const params = new FlowLook().resolve(STRING_MODE, DEFAULT_ZOOM, false);
    expect(params).toEqual(STRING_MODE);
  });

  it('gives back the same object until something changes', () => {
    const look = new FlowLook();
    const first = look.resolve(STRING_MODE, 400, false);
    expect(look.resolve(STRING_MODE, 400, false)).toBe(first);
    expect(look.resolve(STRING_MODE, 401, false)).not.toBe(first);
  });

  it('keeps still under reduced motion at every zoom', () => {
    const params = new FlowLook().resolve(STRING_MODE, 50, true);
    expect(params.travel).toBe(0);
    expect(params.simmer).toBe(0);
    expect(params.thickness).toBe(STRING_MODE.thickness);
  });
});
