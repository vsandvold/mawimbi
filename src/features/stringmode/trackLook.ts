import { loudnessFactor } from '../tracks/loudnessFactor';
import { sliderToDb } from '../tracks/sliderDb';
import { type TrackColor } from '../tracks/types';

const HUE_CIRCLE = 360;

/**
 * Loudness factor of a track's fader. The normalization belongs to it: the
 * fader starts where the two cancel out and the track sounds as recorded.
 * The dimming by the effects sheet does not. That already shows as opacity.
 */
export function faderGain(volume: number, normalizationGainDb: number): number {
  return loudnessFactor(sliderToDb(volume) + normalizationGainDb);
}

/** OKLCH hue of a track's colour, in degrees (Ottosson 2020, OKLab). */
export function trackHue({ r, g, b }: TrackColor): number {
  const [R, G, B] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const greenRed = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const blueYellow = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const degrees = (Math.atan2(blueYellow, greenRed) * 180) / Math.PI;
  return (degrees + HUE_CIRCLE) % HUE_CIRCLE;
}

/** The way back, for the background. What no screen can show is cut off. */
export function oklchToRgb(
  lightness: number,
  chroma: number,
  hue: number,
): [number, number, number] {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toShown(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toShown(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toShown(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function toShown(linear: number): number {
  const c = Math.min(1, Math.max(0, linear));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
