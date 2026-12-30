export type Rgb = { r: number; g: number; b: number };
export type Ink = 'black' | 'white';

/** Where black and white have the same contrast (WCAG 2): √(0.05 · 1.05) − 0.05. */
const MIDDLE_LUMINANCE = 0.179;

/** What can be read best on a colour. Contrast works both ways, so it is also
    the ground on which that colour itself is read best. */
export function inkOn(color: Rgb): Ink {
  return luminance(color) > MIDDLE_LUMINANCE ? 'black' : 'white';
}

/** `share` of a colour over a grey, as `color-mix(in srgb, …)` does it. */
export function mixOver(color: Rgb, share: number, grey: number): Rgb {
  const mix = (channel: number) => channel * share + grey * (1 - share);
  return { r: mix(color.r), g: mix(color.g), b: mix(color.b) };
}

function luminance({ r, g, b }: Rgb): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
