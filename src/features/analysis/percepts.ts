// Ties the CQT's own layout to String mode's perceptual analyser (spec 010,
// decision 6), so the worker, the main-thread fallback and the live path all
// describe the same bins at the same times.

import {
  PerceptualAnalyser,
  type PerceptualFeatures,
} from '../stringmode/perceptualFeatures';
import {
  analyseCQT,
  readCQT,
  BINS_PER_OCTAVE,
  computeNumberBins,
  HOP_SECONDS,
  MIN_FREQUENCY,
} from './CQTAnalyser';

/** About 5 s of sound, or a fifth of a second of work on a desktop. */
const FRAMES_BETWEEN_BREAKS = 200;

/**
 * Seconds between CQT frames as they are really taken. The hop is a whole
 * number of samples, so at 44.1 kHz it is 1103 samples and not 25 ms exactly.
 * The difference is 0.27 s after ten minutes, far too much for a ribbon that
 * has to strike the beam when the sound does.
 */
export function perceptHopSeconds(sampleRate: number): number {
  return Math.round(HOP_SECONDS * sampleRate) / sampleRate;
}

export function createPerceptualAnalyser(
  sampleRate: number,
): PerceptualAnalyser {
  return new PerceptualAnalyser({
    binCount: computeNumberBins(sampleRate),
    binsPerOctave: BINS_PER_OCTAVE,
    minFrequency: MIN_FREQUENCY,
    hop: perceptHopSeconds(sampleRate),
  });
}

/** Everything String mode draws a track from. */
export function analysePercepts(
  channelData: Float32Array[],
  sampleRate: number,
  length: number,
): PerceptualFeatures {
  const analyser = createPerceptualAnalyser(sampleRate);
  analyseCQT(channelData, sampleRate, length, (magnitudes) =>
    analyser.push(magnitudes),
  );
  return analyser.finish();
}

/**
 * The same, with a break after each few seconds of sound. A long track takes
 * many seconds, and something more urgent can go ahead in a break. To give up,
 * `takeBreak` rejects.
 */
export async function analysePerceptsWithBreaks(
  channelData: Float32Array[],
  sampleRate: number,
  length: number,
  takeBreak: () => Promise<void>,
): Promise<PerceptualFeatures> {
  const analyser = createPerceptualAnalyser(sampleRate);
  let frames = 0;
  for (const magnitudes of readCQT(channelData, sampleRate, length)) {
    analyser.push(magnitudes);
    if (++frames % FRAMES_BETWEEN_BREAKS === 0) await takeBreak();
  }
  return analyser.finish();
}

/** The buffers behind a set of features, to transfer instead of clone. */
export function perceptBuffers(features: PerceptualFeatures): Transferable[] {
  return Object.values(features)
    .filter((value): value is Float32Array => value instanceof Float32Array)
    .map((series) => series.buffer as ArrayBuffer);
}
