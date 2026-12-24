// Polyphony: one line per simultaneous note, highest first.
//
// Listeners follow the top voice most readily, so it takes the track's main
// ribbon and the notes under it are drawn as quieter companions.

import {
  buildFlowLine,
  REST_MIDI,
  type FlowLine,
  type LineOptions,
} from './flowLine';
import { type PerceptualFeatures } from './perceptualFeatures';

export type NoteLike = {
  startTime: number;
  endTime: number;
  midiNote: number;
};

export const MAX_VOICES = 4;

/** Gain of the n-th voice below the top one. */
export function voiceGain(index: number): number {
  return index === 0 ? 1 : 0.5;
}

export function buildVoiceLines(
  features: PerceptualFeatures,
  notes: readonly NoteLike[],
  projectPeak: number,
  options: LineOptions,
): FlowLine[] {
  const { hop, count } = features;
  const pitches = Array.from({ length: MAX_VOICES }, () =>
    new Float32Array(count).fill(Number.NaN),
  );
  let used = 0;
  for (let i = 0; i < count; i++) {
    const t = (i + 1) * hop;
    const active: number[] = [];
    for (const n of notes) {
      if (t >= n.startTime && t < n.endTime) active.push(n.midiNote);
    }
    active.sort((a, b) => b - a);
    const voices = Math.min(MAX_VOICES, active.length);
    used = Math.max(used, voices);
    for (let v = 0; v < voices; v++) pitches[v][i] = active[v];
  }
  const tonalness = new Float32Array(count).fill(1);
  // One fundamental cannot explain a chord, so "upper partials" are really
  // other notes. Counting them would call every soft chord rough.
  const tristimulus = Float32Array.from(features.tristimulus);
  for (let i = 0; i < count; i++) {
    if (Number.isFinite(pitches[1][i])) tristimulus[i * 3 + 2] = 0;
  }
  const chord = { ...features, tonalness, tristimulus };
  const top = pitches[0].map((p) => (Number.isFinite(p) ? p : REST_MIDI));
  return pitches
    .slice(0, used)
    .map((pitch) =>
      buildFlowLine({ ...chord, pitch }, projectPeak, options, top),
    );
}
