// Ties the CQT's own layout to String mode's perceptual analyser (spec 010,
// decision 6), so the worker, the main-thread fallback and the live path all
// describe the same bins at the same times.

import {
  PerceptualAnalyser,
  type PerceptualFeatures,
} from '../stringmode/perceptualFeatures';
import {
  analyseCQTMagnitudes,
  BINS_PER_OCTAVE,
  computeNumberBins,
  HOP_SECONDS,
  MIN_FREQUENCY,
} from './CQTAnalyser';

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

/** One full CQT for the percepts alone: no bytes and no tiles are made. */
export function analysePercepts(
  channelData: Float32Array[],
  sampleRate: number,
  length: number,
): PerceptualFeatures {
  const analyser = createPerceptualAnalyser(sampleRate);
  analyseCQTMagnitudes(channelData, sampleRate, length, (magnitudes) =>
    analyser.push(magnitudes),
  );
  return analyser.finish();
}

/** The buffers behind a set of features, to transfer instead of clone. */
export function perceptBuffers(features: PerceptualFeatures): Transferable[] {
  return Object.values(features)
    .filter((value): value is Float32Array => value instanceof Float32Array)
    .map((series) => series.buffer as ArrayBuffer);
}
