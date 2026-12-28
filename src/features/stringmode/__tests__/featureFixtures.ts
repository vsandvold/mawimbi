import { type Clip } from '../../tracks/clips';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';

const HOP = 0.025;

/** Of a track that nobody has cut. */
export const WHOLE: Clip = {
  id: 'recording',
  start: 0,
  offset: 0,
  length: Infinity,
};

/** One pitch, held at one loudness from the first frame to the last. */
export function heldTone(
  count: number,
  midi: number,
  loudness = 1,
): PerceptualFeatures {
  const constant = (value: number, perFrame = 1) =>
    new Float32Array(count * perFrame).fill(value);
  return {
    hop: HOP,
    count,
    loudness: constant(loudness),
    pitch: constant(midi),
    tonalness: constant(1),
    noisiness: constant(0.02),
    tristimulus: constant(1 / 3, 3),
    sharpness: constant(0.5),
    regionMidi: constant(80),
    regionSpread: constant(6),
    attack: constant(0),
  };
}
