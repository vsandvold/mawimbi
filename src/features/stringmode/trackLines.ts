// From what one track sounds like to the lines that draw it (spec 010,
// decision 5): which lines, in which order, and how strong each one is.

import { buildEchoLines } from './echoes';
import {
  AXIS_HIGH_MIDI,
  AXIS_LOW_MIDI,
  buildFlowLine,
  buildHazeLine,
  CH,
  CHANNELS,
  DEFAULT_LINE_OPTIONS,
  type FlowLine,
  REST_MIDI,
} from './flowLine';
import { STRING_MODE } from './flowParams';
import { type FlowLayer } from './flowRenderer';
import { isPercussive, type PerceptualFeatures } from './perceptualFeatures';
import { buildVoiceLines, isChordal, type NoteLike, voiceGain } from './voices';

export type TrackSound = {
  features: PerceptualFeatures;
  /** Empty while the transcription is still running. */
  notes: readonly NoteLike[];
  /** From the instrument label. Without one, the sound itself decides. */
  percussive?: boolean;
  /** Seconds that a live effect preview replaces, until it is committed. */
  preview?: FeaturePatch;
};

export type FeaturePatch = {
  features: PerceptualFeatures;
  startSeconds: number;
};

export type LinePart = {
  line: FlowLine;
  kind: FlowLayer['kind'];
  /** Share of the track's gain. Lower notes of a chord get less. */
  share: number;
};

export type TrackLines = {
  parts: LinePart[];
  laneLow: number;
  laneHigh: number;
};

const HAZE = 0;
const RIBBON = 1;
const ECHO = 2;

/** Pitches held less clearly than this do not widen a track's lane. */
const LANE_MIN_TONALNESS = 0.6;
const LANE_MIN_HALF_RANGE = 7;
const LANE_MARGIN = 1;
const FULL_AXIS = { laneLow: AXIS_LOW_MIDI, laneHigh: AXIS_HIGH_MIDI };

/** A plain wire at rest: a track that is there, but not analysed yet. */
export const RESTING_LINES: TrackLines = {
  parts: [{ line: restingLine(), kind: RIBBON, share: 1 }],
  ...FULL_AXIS,
};

export function buildTrackLines(
  sound: TrackSound,
  projectPeak: number,
): TrackLines {
  const features = sound.preview
    ? patchFeatures(sound.features, sound.preview)
    : sound.features;
  const percussive = sound.percussive ?? isPercussive(sound.features);
  const options = { ...DEFAULT_LINE_OPTIONS, percussive: percussive ? 1 : 0 };

  if (percussive) {
    const line = buildFlowLine(features, projectPeak, options);
    const haze = buildHazeLine(features, line, 1);
    return { parts: [{ line: haze, kind: HAZE, share: 1 }], ...FULL_AXIS };
  }

  const voices = buildVoiceLines(features, sound.notes, projectPeak, options);
  const parts: LinePart[] = isChordal(sound.notes)
    ? []
    : [{ line: buildHazeLine(features, voices[0]), kind: HAZE, share: 1 }];
  voices.forEach((line, i) => {
    const share = voiceGain(i);
    for (const echo of buildEchoLines(line, STRING_MODE)) {
      parts.push({ line: echo, kind: ECHO, share });
    }
    parts.push({ line, kind: RIBBON, share });
  });
  return { parts, ...laneRange(features) };
}

/**
 * The features with one stretch replaced. Both were taken at the same hop, so
 * a frame of the patch lands on the frame of the same moment.
 */
export function patchFeatures(
  features: PerceptualFeatures,
  patch: FeaturePatch,
): PerceptualFeatures {
  const first = Math.round(patch.startSeconds / features.hop);
  const patched = { ...features };
  for (const key of Object.keys(features) as (keyof PerceptualFeatures)[]) {
    const series = features[key];
    const replacement = patch.features[key];
    if (!(series instanceof Float32Array)) continue;
    if (!(replacement instanceof Float32Array)) continue;
    const perFrame = series.length / features.count;
    const at = first * perFrame;
    const copy = Float32Array.from(series);
    copy.set(replacement.subarray(0, Math.max(0, copy.length - at)), at);
    Object.assign(patched, { [key]: copy });
  }
  return patched;
}

function laneRange({ pitch, tonalness }: PerceptualFeatures) {
  let low = Infinity;
  let high = -Infinity;
  pitch.forEach((midi, i) => {
    if (!Number.isFinite(midi) || tonalness[i] < LANE_MIN_TONALNESS) return;
    low = Math.min(low, midi);
    high = Math.max(high, midi);
  });
  if (!Number.isFinite(low)) return FULL_AXIS;
  const middle = (low + high) / 2;
  const half = Math.max(LANE_MIN_HALF_RANGE, (high - low) / 2 + LANE_MARGIN);
  return { laneLow: middle - half, laneHigh: middle + half };
}

function restingLine(): FlowLine {
  const count = 2;
  const data = new Float32Array(count * CHANNELS);
  for (let i = 0; i < count; i++) data[i * CHANNELS + CH.pitch] = REST_MIDI;
  return { hop: 1, count, data };
}
