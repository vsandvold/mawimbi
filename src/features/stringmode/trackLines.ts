// From what one track sounds like to the lines that draw it (spec 010,
// decision 5): which lines, in which order, and how strong each one is.

import { arrangePercepts } from '../arrange/arrangePercepts';
import { arrangeNotes } from '../arrange/arrangeTimes';
import { type Clip } from '../tracks/clips';
import { type CurvePoint } from '../tracks/curves';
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
  withCoarser,
} from './flowLine';
import { STRING_MODE } from './flowParams';
import { type FlowLayer } from './flowRenderer';
import {
  isPercussive,
  type PerceptualFeatures,
} from '../analysis/perceptualFeatures';
import { buildChordLines, isChordal, type NoteLike, voiceGain } from './voices';

/** The whole recording, and what is played of it. */
export type TrackSound = {
  features: PerceptualFeatures;
  /** Empty while the transcription is still running. */
  notes: readonly NoteLike[];
  clips: readonly Clip[];
  /** Its fades, and those of the mix. */
  curves?: readonly (readonly CurvePoint[])[];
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
  /** Where the lines begin in the song, in seconds. */
  startTime: number;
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
  startTime: 0,
  ...FULL_AXIS,
};

/**
 * What kind of lines a track has, and where its lane is, is decided by the
 * whole recording. An edit must not change how the rest of the track looks,
 * unless a note is shifted out of the lane.
 */
export function buildTrackLines(
  sound: TrackSound,
  projectPeak: number,
): TrackLines {
  const recording = sound.preview
    ? patchFeatures(sound.features, sound.preview)
    : sound.features;
  const { features, startTime } = arrangePercepts(
    recording,
    sound.clips,
    sound.curves,
  );
  if (features.count === 0) return RESTING_LINES;
  const percussive = sound.percussive ?? isPercussive(sound.features);
  const options = { ...DEFAULT_LINE_OPTIONS, percussive: percussive ? 1 : 0 };

  if (percussive) {
    const line = buildFlowLine(features, projectPeak, options);
    const haze = buildHazeLine(features, line, 1);
    const parts: LinePart[] = [
      { line: withCoarser(haze), kind: HAZE, share: 1 },
    ];
    return { parts, startTime, ...FULL_AXIS };
  }

  const isChord = isChordal(sound.notes);
  const notes = arrangeNotes(sound.notes, sound.clips).map((note) => ({
    ...note,
    startTime: note.startTime - startTime,
    endTime: note.endTime - startTime,
  }));
  const voices = isChord
    ? buildChordLines(features, notes, projectPeak, options)
    : [buildFlowLine(features, projectPeak, options)];
  const parts: LinePart[] = [];
  if (!isChord) {
    const haze = withCoarser(buildHazeLine(features, voices[0]));
    parts.push({ line: haze, kind: HAZE, share: 1 });
  }
  voices.forEach((line, i) => {
    const share = voiceGain(i);
    for (const echo of buildEchoLines(line, STRING_MODE)) {
      parts.push({ line: echo, kind: ECHO, share });
    }
    parts.push({ line: withCoarser(line), kind: RIBBON, share });
  });
  return { parts, startTime, ...laneRange([recording, features]) };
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

/** A note that was shifted beyond the others still has to be in the picture. */
function laneRange(sounds: PerceptualFeatures[]) {
  let low = Infinity;
  let high = -Infinity;
  for (const { pitch, tonalness } of sounds) {
    pitch.forEach((midi, i) => {
      if (!Number.isFinite(midi) || tonalness[i] < LANE_MIN_TONALNESS) return;
      low = Math.min(low, midi);
      high = Math.max(high, midi);
    });
  }
  if (!Number.isFinite(low)) return FULL_AXIS;
  const middle = (low + high) / 2;
  const half = Math.max(LANE_MIN_HALF_RANGE, (high - low) / 2 + LANE_MARGIN);
  return { laneLow: middle - half, laneHigh: middle + half };
}

function restingLine(): FlowLine {
  const count = 2;
  const data = new Float32Array(count * CHANNELS);
  for (let i = 0; i < count; i++) data[i * CHANNELS + CH.pitch] = REST_MIDI;
  return withCoarser({ hop: 1, count, data });
}
