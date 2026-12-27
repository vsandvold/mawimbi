import { sliderToDb } from '../tracks/sliderDb';
import { type TrackColor } from '../tracks/types';

/** Ten decibels are heard as twice, or half, as loud. */
const DB_PER_DOUBLING = 10;
const HUE_CIRCLE = 360;

/**
 * Loudness factor of a track's fader. The normalization belongs to it: the
 * fader starts where the two cancel out and the track sounds as recorded.
 * The dimming by the effects sheet does not. That already shows as opacity.
 */
export function faderGain(volume: number, normalizationGainDb: number): number {
  return loudnessFactor(sliderToDb(volume) + normalizationGainDb);
}

/** By how much `db` makes a sound louder to the ear. */
export function loudnessFactor(db: number): number {
  return 2 ** (db / DB_PER_DOUBLING);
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

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
