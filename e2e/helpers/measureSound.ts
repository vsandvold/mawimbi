/**
 * Measures sound that is held in memory: a rendered buffer or a decoded file.
 * `soundOutput.ts` does the same for what the app is playing right now.
 */

const CENTS_PER_OCTAVE = 1200;
/** Wide enough to report a wrong semitone, too narrow to reach an octave. */
const TUNING_SEARCH_CENTS = 150;
/** Below this there is no tone to speak of. */
const SILENT_LEVEL = 0.001;
const REFINE_STEPS = 20;

const TRACE_WINDOW_S = 0.02;
const TRACE_STEP_S = 0.01;

const LEVEL_WINDOW_S = 0.05;
const LEVEL_STEP_S = 0.05;

const ENVELOPE_WINDOW_S = 0.001;
/** An onset is where the sound first reaches this share of its loudest peak. */
const ONSET_THRESHOLD = 0.3;
/** What follows sooner than this belongs to the same sound. */
const MIN_GAP_S = 0.05;

/**
 * Peak amplitude of one frequency, 0 to 1. The longer the sound, the sharper
 * it listens: over 1 s a tone 2 Hz away is not heard at all. For a tone that
 * may be slightly out of tune, such as a shifted one, pass about 0.2 s.
 */
export function getLevelAt(
  samples: Float32Array,
  sampleRate: number,
  frequencyHz: number,
): number {
  // The oscillator is turned step by step: calling sin and cos for every
  // sample makes the tuning search take seconds.
  const step = (2 * Math.PI * frequencyHz) / sampleRate;
  const stepCos = Math.cos(step);
  const stepSin = Math.sin(step);
  const windowStep = (2 * Math.PI) / samples.length;
  const windowCos = Math.cos(windowStep);
  const windowSin = Math.sin(windowStep);
  let cos = 1;
  let sin = 0;
  let wCos = 1;
  let wSin = 0;
  let re = 0;
  let im = 0;
  for (let i = 0; i < samples.length; i++) {
    // A Hann window, so that one tone does not leak into the other.
    const weighted = (1 - wCos) * samples[i];
    re += weighted * cos;
    im += weighted * sin;
    const nextCos = cos * stepCos - sin * stepSin;
    sin = sin * stepCos + cos * stepSin;
    cos = nextCos;
    const nextWCos = wCos * windowCos - wSin * windowSin;
    wSin = wSin * windowCos + wCos * windowSin;
    wCos = nextWCos;
  }
  return (2 * Math.hypot(re, im)) / samples.length;
}

/**
 * How far the tone near `expectedHz` is from it, in cents: 100 is a semitone
 * too high. Give it a second or more of a steady tone. Throws when there is
 * no tone within a semitone and a half.
 */
export function getTuningCents(
  samples: Float32Array,
  sampleRate: number,
  expectedHz: number,
): number {
  const levelAtCents = (cents: number) =>
    getLevelAt(
      samples,
      sampleRate,
      expectedHz * 2 ** (cents / CENTS_PER_OCTAVE),
    );

  // Half of the distance at which the window starts to miss a tone.
  const stepHz = sampleRate / samples.length;
  const stepCents = CENTS_PER_OCTAVE * Math.log2(1 + stepHz / expectedHz);
  let best = 0;
  let bestLevel = 0;
  for (
    let cents = -TUNING_SEARCH_CENTS;
    cents <= TUNING_SEARCH_CENTS;
    cents += stepCents
  ) {
    const level = levelAtCents(cents);
    if (level > bestLevel) [best, bestLevel] = [cents, level];
  }

  const isAtEdge = Math.abs(best) > TUNING_SEARCH_CENTS - stepCents;
  if (bestLevel < SILENT_LEVEL || isAtEdge) {
    throw new Error(`no tone near ${expectedHz} Hz`);
  }
  return findPeak(levelAtCents, best - stepCents, best + stepCents);
}

/** Times in seconds at which a sound starts after silence. */
export function getOnsetTimes(
  samples: Float32Array,
  sampleRate: number,
): number[] {
  const windowSize = Math.round(ENVELOPE_WINDOW_S * sampleRate);
  const threshold = ONSET_THRESHOLD * getPeak(samples);
  if (threshold < ONSET_THRESHOLD * SILENT_LEVEL) return [];

  const onsets: number[] = [];
  let lastLoud = -Infinity;
  for (let start = 0; start < samples.length; start += windowSize) {
    if (getPeak(samples.subarray(start, start + windowSize)) < threshold) {
      continue;
    }
    const time = start / sampleRate;
    if (time - lastLoud > MIN_GAP_S) onsets.push(time);
    lastLoud = time;
  }
  return onsets;
}

/** Loudest sample, 0 to 1 and above when it is too loud for a file. */
export function getPeak(samples: Float32Array): number {
  return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
}

/** Average level (RMS): a steady tone has 0.71 of its peak. */
export function getRms(samples: Float32Array): number {
  const sum = samples.reduce((total, sample) => total + sample * sample, 0);
  return Math.sqrt(sum / samples.length);
}

export type TracePoint = { time: number; frequencyHz: number; level: number };

/**
 * Which of the tones is the loudest over time, and how loud it is. The tones
 * have to be 200 Hz or more apart, or the window cannot tell them from each
 * other.
 */
export function traceTones(
  samples: Float32Array,
  sampleRate: number,
  frequenciesHz: number[],
): TracePoint[] {
  const points: TracePoint[] = [];
  const seconds = samples.length / sampleRate;
  for (let time = 0; time + TRACE_WINDOW_S <= seconds; time += TRACE_STEP_S) {
    const window = cut(samples, sampleRate, time, time + TRACE_WINDOW_S);
    const [loudest] = frequenciesHz
      .map((frequencyHz) => ({
        time,
        frequencyHz,
        level: getLevelAt(window, sampleRate, frequencyHz),
      }))
      .sort((a, b) => b.level - a.level);
    points.push(loudest);
  }
  return points;
}

/** How loud one frequency is over time, 0 to 1, for sound that fades. */
export function traceLevel(
  samples: Float32Array,
  sampleRate: number,
  frequencyHz: number,
): { time: number; level: number }[] {
  const points: { time: number; level: number }[] = [];
  const seconds = samples.length / sampleRate;
  for (let i = 0; i * LEVEL_STEP_S + LEVEL_WINDOW_S <= seconds; i++) {
    const from = i * LEVEL_STEP_S;
    const window = cut(samples, sampleRate, from, from + LEVEL_WINDOW_S);
    points.push({
      time: from + LEVEL_WINDOW_S / 2,
      level: getLevelAt(window, sampleRate, frequencyHz),
    });
  }
  return points;
}

/** The part between two times in seconds. */
export function cut(
  samples: Float32Array,
  sampleRate: number,
  from: number,
  to: number,
): Float32Array {
  return samples.subarray(
    Math.round(from * sampleRate),
    Math.round(to * sampleRate),
  );
}

/** Ternary search for the top of a curve with one peak. */
function findPeak(
  curve: (x: number) => number,
  from: number,
  to: number,
): number {
  let [low, high] = [from, to];
  for (let i = 0; i < REFINE_STEPS; i++) {
    const third = (high - low) / 3;
    if (curve(low + third) < curve(high - third)) low += third;
    else high -= third;
  }
  return (low + high) / 2;
}
