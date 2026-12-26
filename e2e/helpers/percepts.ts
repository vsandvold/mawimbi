/**
 * Sounds that were never uploaded, as the analysis would describe them. They
 * give a check exact control over one quality while the others stay equal, and
 * an hour of music without an hour of audio.
 */
import type { PerceptualFeatures } from '../../src/features/stringmode/perceptualFeatures';

const HOP_S = 0.025;

export type Sound = {
  midi: number;
  loudness?: number;
  /** 0 dull to 1 sharp. */
  sharpness?: number;
};

/** `null` is silence. The function is asked once per frame. */
export function perceptsOf(
  seconds: number,
  soundAt: (time: number) => Sound | null,
): PerceptualFeatures {
  const count = Math.round(seconds / HOP_S);
  const series = (perFrame = 1) => new Float32Array(count * perFrame);
  const percepts: PerceptualFeatures = {
    hop: HOP_S,
    count,
    loudness: series(),
    pitch: series().fill(Number.NaN),
    tonalness: series(),
    noisiness: series(),
    tristimulus: series(3).fill(1 / 3),
    sharpness: series(),
    regionMidi: series(),
    regionSpread: series().fill(6),
    attack: series(),
  };
  for (let i = 0; i < count; i++) {
    const sound = soundAt((i + 1) * HOP_S);
    if (!sound) continue;
    percepts.loudness[i] = sound.loudness ?? 1;
    percepts.pitch[i] = sound.midi;
    percepts.tonalness[i] = 1;
    percepts.sharpness[i] = sound.sharpness ?? 0.4;
    percepts.regionMidi[i] = sound.midi;
  }
  return percepts;
}
