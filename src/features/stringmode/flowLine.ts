// Features in, drawable line out. Runs once per track, offline.
//
// The spike smooths with a causal attack/release follower, so the drawn
// pitch trails the heard pitch. The whole take is already known, so this
// uses a ZERO-PHASE smoother instead: the line crosses "now" at the moment
// the pitch is heard. The same property gives anticipation for free: out of
// a rest, the line starts leaning toward a note shortly before it sounds.

import {
  hzToCam,
  SHARPNESS_CAMS,
  type PerceptualFeatures,
} from '../analysis/perceptualFeatures';

/** The pitch axis every layer shares: ribbons and drums. */
export const AXIS_LOW_MIDI = 24;
export const AXIS_HIGH_MIDI = 96;
/** Rest is the middle of the axis, so silence is a line at mid-screen. */
export const REST_MIDI = (AXIS_LOW_MIDI + AXIS_HIGH_MIDI) / 2;

/** Floats per frame, laid out as two RGBA texels. */
export const CHANNELS = 8;
export const CH = {
  pitch: 0, // MIDI, continuous, never NaN
  loudness: 1, // 0..1 of the project's loudest moment
  tonalness: 2, // 0..1
  sharpness: 3, // 0..1
  brilliance: 4, // 0..1, brightness of the timbre itself, pitch removed
  roughness: 5, // 0..1, beating of unresolved partials, plus breath and noise
  spread: 6, // unpitched lines: semitones, how wide the spectrum is
  ripple: 6, // ribbons: -1..1, the sound's own vibrato, tremolo and swell
  attack: 7, // 0..1
} as const;

export type LineOptions = {
  /** Zero-phase Gaussian, seconds. Keeps vibrato, removes the 25 ms stair. */
  pitchSmoothing: number;
  /** Rests shorter than this are bridged: one phrase stays one stream. */
  bridgeGap: number;
  /** How long the line takes to settle to rest, and to leave it. */
  settle: number;
  /** 0..1, how strongly to treat the track as unpitched. */
  percussive: number;
};

export const DEFAULT_LINE_OPTIONS: LineOptions = {
  pitchSmoothing: 0.03,
  bridgeGap: 0.32,
  settle: 0.35,
  percussive: 0,
};

/**
 * Loudness the display treats as "full": a high percentile over the whole
 * project, so one stray peak cannot make everything else look quiet.
 */
export function projectReference(
  loudness: readonly Float32Array[],
  percentile = 0.97,
): number {
  let count = 0;
  for (const series of loudness) count = Math.max(count, series.length);
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    let peak = 0;
    for (const series of loudness) peak = Math.max(peak, series[i] ?? 0);
    if (peak > 0.05) peaks.push(peak);
  }
  if (peaks.length === 0) return 1;
  peaks.sort((a, b) => a - b);
  return peaks[Math.floor((peaks.length - 1) * percentile)];
}

export type FlowLine = {
  hop: number;
  count: number;
  data: Float32Array;
  /**
   * The same line in ever fewer frames, for looking further back. Echoes have
   * none: they are about the present.
   */
  coarser?: readonly Float32Array[];
};

/** Frames that one frame of the next coarser line stands for: 0.2 s, 1.6 s. */
export const COARSENING = 8;
const COARSER_LINES = 2;

/** Fraction of the loudest moment under which a frame counts as rest. */
const REST_LOUDNESS = 0.035;
const MIN_TONAL = 0.35;
const TIMBRE_SMOOTHING_S = 0.07;

export function buildFlowLine(
  features: PerceptualFeatures,
  projectPeak: number,
  options: LineOptions = DEFAULT_LINE_OPTIONS,
  /** Companion voices of a chord take their timbre from the top note. */
  timbrePitch?: Float32Array,
): FlowLine {
  const { hop, count } = features;
  const data = new Float32Array(count * CHANNELS);
  if (count === 0) return { hop, count, data };

  const peak = Math.max(projectPeak, 1e-6);
  const tonal = settleTonalness(features, options.percussive);
  const target = new Float32Array(count).fill(Number.NaN);
  for (let i = 0; i < count; i++) {
    const voiced =
      features.loudness[i] / peak > REST_LOUDNESS && tonal[i] > MIN_TONAL;
    if (voiced && Number.isFinite(features.pitch[i])) {
      target[i] = features.pitch[i];
    }
  }
  dropBlips(target, Math.max(2, Math.round(0.06 / hop)));
  fillRests(target, hop, options);
  const pitch = gaussian(target, options.pitchSmoothing / hop);
  const sharpness = gaussian(features.sharpness, 0.05 / hop);
  // Timbre is heard as one quality averaged over time, not frame by frame,
  // so its descriptors are smoothed well past the pitch.
  const timbre = describeTimbre(features, timbrePitch ?? pitch);
  const brilliance = gaussian(timbre.brilliance, TIMBRE_SMOOTHING_S / hop);
  const roughness = gaussian(timbre.roughness, TIMBRE_SMOOTHING_S / hop);
  const ripple = findRipple(features, pitch, tonal);
  const attack = findAttacks(features);

  for (let i = 0; i < count; i++) {
    const at = i * CHANNELS;
    data[at + CH.pitch] = pitch[i];
    data[at + CH.loudness] = clamp01(features.loudness[i] / peak);
    data[at + CH.tonalness] = tonal[i];
    data[at + CH.sharpness] = sharpness[i];
    data[at + CH.brilliance] = brilliance[i];
    data[at + CH.roughness] = roughness[i];
    data[at + CH.ripple] = ripple[i];
    data[at + CH.attack] = attack[i];
  }
  return { hop, count, data };
}

/** Adds the coarser lines. */
export function withCoarser(line: FlowLine): FlowLine {
  const coarser: Float32Array[] = [];
  let finest = line.data;
  for (let i = 0; i < COARSER_LINES; i++) {
    finest = coarsen(finest);
    coarser.push(finest);
  }
  return { ...line, coarser };
}

/**
 * Keeps the loudest frame of each group as it is. An average would lose a
 * short hit, and give a pitch that nobody played.
 */
function coarsen(data: Float32Array): Float32Array {
  const count = data.length / CHANNELS;
  const coarse = new Float32Array(Math.ceil(count / COARSENING) * CHANNELS);
  for (let first = 0, to = 0; first < count; first += COARSENING) {
    let loudest = first;
    const end = Math.min(count, first + COARSENING);
    for (let i = first + 1; i < end; i++) {
      const loudness = data[i * CHANNELS + CH.loudness];
      if (loudness > data[loudest * CHANNELS + CH.loudness]) loudest = i;
    }
    const from = loudest * CHANNELS;
    coarse.set(data.subarray(from, from + CHANNELS), to);
    to += CHANNELS;
  }
  return coarse;
}

/** A re-attack is over, dip and all, within this many seconds. */
const REATTACK_S = 0.05;

/**
 * The analysis measures an attack from one frame to the next. That finds every
 * note that is struck, but not a held one that is bowed or tongued again: the
 * loudness only dips, and comes back over two or three frames. So the way back
 * is measured as a whole.
 *
 * Tremolo dips too, only slower and less deep, which sets the lower limit. The
 * gentlest tonguing is no deeper than that and stays unmarked.
 */
function findAttacks(features: PerceptualFeatures): Float32Array {
  const { attack, count, hop, loudness } = features;
  const frames = Math.max(1, Math.round(REATTACK_S / hop));
  const found = Float32Array.from(attack);
  for (let i = 1; i < count; i++) {
    let lowest = loudness[i];
    for (let j = Math.max(0, i - frames); j < i; j++) {
      lowest = Math.min(lowest, loudness[j]);
    }
    const rise = (loudness[i] - lowest) / (loudness[i] + 0.6);
    const mark = smooth((rise - 0.06) / 0.05);
    if (mark <= found[i]) continue;
    // A struck note has its mark already, and must not get a wider one.
    let struck = 0;
    for (let j = i - frames; j <= i + frames; j++) {
      struck = Math.max(struck, attack[j] ?? 0);
    }
    found[i] = Math.max(found[i], mark * (1 - smooth((struck - 0.25) / 0.2)));
  }
  return found;
}

/**
 * What a held note still does: the quick departures of loudness and pitch
 * from their own recent average. It is measured, never invented, so a truly
 * steady tone has none and its ribbon rests.
 */
function findRipple(
  features: PerceptualFeatures,
  pitch: Float32Array,
  tonal: Float32Array,
): Float32Array {
  const { count, loudness, hop } = features;
  const slowLoudness = gaussian(loudness, 0.16 / hop);
  const slowPitch = gaussian(pitch, 0.16 / hop);
  const ripple = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const swell = (loudness[i] - slowLoudness[i]) / (slowLoudness[i] + 0.3);
    // Vibrato is within a semitone; a larger departure is a new note.
    const bend = pitch[i] - slowPitch[i];
    const vibrato = Math.abs(bend) < 1 ? bend : 0;
    ripple[i] = clamp(2.2 * swell + 1.6 * vibrato * tonal[i], -1, 1);
  }
  return gaussian(ripple, 0.025 / hop);
}

/**
 * The two qualities listeners agree on when describing timbre, one value
 * each. Neither exposes partials: they are fused by the ear before any of
 * this is heard.
 *
 * Roughness is an estimate, not a model. Partials 5 and up share critical
 * bands and beat at the fundamental's rate; that beating is roughest near
 * 70 Hz and gone by about 300 Hz. Detuning between instruments inside one
 * track is not caught, because the CQT cannot resolve it.
 */
export function describeTimbre(
  features: PerceptualFeatures,
  pitch: Float32Array,
): { brilliance: Float32Array; roughness: Float32Array } {
  const { count, sharpness, tristimulus, noisiness } = features;
  const brilliance = new Float32Array(count);
  const roughness = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const hz = 440 * 2 ** ((pitch[i] - 69) / 12);
    const above = sharpness[i] * SHARPNESS_CAMS + 4 - hzToCam(hz);
    brilliance[i] = clamp01((above - 1) / 18);
    const rate = hz / 70;
    const beating = rate * Math.exp(1 - rate);
    const upper = tristimulus[i * 3 + 2] * (0.5 + brilliance[i]);
    const noise = smooth((noisiness[i] - 0.06) / 0.34);
    roughness[i] = clamp01(1.7 * upper * beating + 0.85 * noise);
  }
  return { brilliance, roughness };
}

/** Where unpitched energy sits: same layout, region in place of pitch. */
export function buildHazeLine(
  features: PerceptualFeatures,
  line: FlowLine,
  percussive = 0,
): FlowLine {
  const { count, hop } = features;
  const data = Float32Array.from(line.data);
  const weight = new Float32Array(count);
  const weighted = new Float32Array(count);
  const spread = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    weight[i] = features.loudness[i] + 1e-4;
    weighted[i] = features.regionMidi[i] * weight[i];
    spread[i] = features.regionSpread[i] * weight[i];
  }
  // Loudness-weighted smoothing: a hit owns its neighbourhood, so a quiet
  // tail cannot drag the haze away from where the hit was heard.
  const w = gaussian(weight, 0.03 / hop);
  const m = gaussian(weighted, 0.03 / hop);
  const s = gaussian(spread, 0.03 / hop);
  for (let i = 0; i < count; i++) {
    const at = i * CHANNELS;
    data[at + CH.pitch] = clamp(
      REST_MIDI + (m[i] / w[i] - REST_MIDI) * 0.85,
      AXIS_LOW_MIDI + 4,
      AXIS_HIGH_MIDI - 6,
    );
    data[at + CH.spread] = s[i] / w[i];
    // A note change is not noise: only spectrum shape decides here, not how
    // long the pitch has held.
    data[at + CH.tonalness] = Math.max(
      line.data[at + CH.tonalness],
      features.tonalness[i] * (1 - 0.9 * percussive),
    );
  }
  return { hop, count, data };
}

/**
 * A pitch needs time to be heard as one. Tonalness counts only where the
 * estimate holds still, which is what separates a tone from a click.
 */
function settleTonalness(
  features: PerceptualFeatures,
  percussive: number,
): Float32Array {
  const { count, pitch, tonalness } = features;
  const raw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(pitch[i])) continue;
    let steady = 0;
    let seen = 0;
    for (let d = -3; d <= 3; d++) {
      const other = pitch[i + d];
      if (d === 0 || other === undefined) continue;
      seen++;
      if (Math.abs(other - pitch[i]) < 0.35 * Math.abs(d) + 0.35) steady++;
    }
    const held = clamp01(((seen ? steady / seen : 0) - 0.3) / 0.35);
    raw[i] = tonalness[i] * held * (1 - 0.9 * percussive);
  }
  return gaussian(raw, 0.8);
}

function dropBlips(series: Float32Array, minimum: number): void {
  let i = 0;
  while (i < series.length) {
    if (Number.isNaN(series[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < series.length && !Number.isNaN(series[i])) i++;
    if (i - start < minimum) series.fill(Number.NaN, start, i);
  }
}

function fillRests(
  series: Float32Array,
  hop: number,
  options: LineOptions,
): void {
  const n = series.length;
  let i = 0;
  while (i < n) {
    if (!Number.isNaN(series[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < n && Number.isNaN(series[i])) i++;
    const before = start > 0 ? series[start - 1] : Number.NaN;
    const after = i < n ? series[i] : Number.NaN;
    const span = i - start;
    const bridge =
      span * hop <= options.bridgeGap &&
      Number.isFinite(before) &&
      Number.isFinite(after);
    const settle = Math.max(1, options.settle / hop);
    for (let j = start; j < i; j++) {
      if (bridge) {
        const u = smooth((j - start + 1) / (span + 1));
        series[j] = before + (after - before) * u;
        continue;
      }
      const out = Number.isFinite(before)
        ? 1 - smooth((j - start) / settle)
        : 0;
      const back = Number.isFinite(after) ? 1 - smooth((i - j) / settle) : 0;
      let value = REST_MIDI;
      if (out > 0) value += (before - REST_MIDI) * out;
      if (back > 0) value += (after - REST_MIDI) * back;
      series[j] = value;
    }
  }
}

export function gaussian(series: Float32Array, sigma: number): Float32Array {
  if (sigma < 0.2) return Float32Array.from(series);
  const radius = Math.ceil(sigma * 3);
  const kernel: number[] = [];
  for (let d = -radius; d <= radius; d++) {
    kernel.push(Math.exp((-0.5 * d * d) / (sigma * sigma)));
  }
  const out = new Float32Array(series.length);
  for (let i = 0; i < series.length; i++) {
    let sum = 0;
    let weight = 0;
    for (let d = -radius; d <= radius; d++) {
      const at = i + d;
      if (at < 0 || at >= series.length) continue;
      sum += series[at] * kernel[d + radius];
      weight += kernel[d + radius];
    }
    out[i] = sum / weight;
  }
  return out;
}

function smooth(u: number): number {
  const v = clamp01(u);
  return v * v * (3 - 2 * v);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? clamp(v, 0, 1) : 0;
}

/** As in GLSL. */
export function smoothstep(from: number, to: number, v: number): number {
  return smooth((v - from) / (to - from));
}
