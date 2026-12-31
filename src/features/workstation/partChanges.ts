// What one changes about a part in the drawers Edit and Effects (specs 014,
// decision 5, and 016): how far each goes, in which steps, and how to say it.

import {
  type ClipEffectId,
  MAX_CLIP_GAIN_DB,
  MAX_STRETCH,
  MIN_CLIP_GAIN_DB,
  MIN_STRETCH,
} from '../tracks/clips';
import { MAX_SEMITONES, MIN_SEMITONES, ORIGINAL_PITCH } from '../tracks/pitch';
import { type SliderScale } from '../../shared/ui/slider';
import { AMOUNT_SCALE, formatAmount } from './effectAmounts';

/** What the buttons in Edit choose, and a drag then changes. */
export type EditMode =
  | 'volume'
  | 'pitch'
  | 'time'
  | 'length'
  | 'fadeIn'
  | 'fadeOut'
  /** How far away from the part its copy goes. */
  | 'clone';

export type ChangeKind = EditMode | ClipEffectId;

/** What the scales of a part depend on. */
export type Measure = {
  isOnBeat: boolean;
  /** How long one is, in seconds. */
  beat: number;
  /** How long the part is. */
  seconds: number;
  /** How far it goes at least, in seconds. */
  reach: number;
};

/**
 * Semitones, percent of the recorded length, dB, steps in time (half beats, or
 * moments of `FINE_MOVE_S` off the beat), seconds of a fade, and amounts of
 * effects.
 */
export type PartValues = Record<ChangeKind, number>;

/** While the sound of a change is being made, which can take seconds. */
export const CHANGING = 'changing…';

/** To put right what was played a little early or late. */
export const FINE_MOVE_S = 0.02;

const PERCENT = 100;
/** For a finger that holds the part. The slider is finer. */
const LENGTH_STEP = 5;
const FADE_STEP_S = 0.05;
/** Shorter, it is none. */
const MIN_FADE_S = 0.05;
/** Steps of its slider. Short ones are told apart best. */
const FADE_POSITIONS = 100;
/** Four beats. */
const MAX_HALF_BEATS = 8;
/** Half a second. */
const MAX_MOMENTS = 25;
const MS_PER_MOMENT = 1000 * FINE_MOVE_S;

/** Steps of the slider on each side of the recorded length. */
const LENGTH_POSITIONS = 50;
const PER_SHORTER = (PERCENT - PERCENT * MIN_STRETCH) / LENGTH_POSITIONS;
const PER_LONGER = (PERCENT * MAX_STRETCH - PERCENT) / LENGTH_POSITIONS;

/** How far a finger goes for a step, or for one of the slider's if it is uneven. */
const PX_PER_STEP: Record<EditMode, number> = {
  volume: 8,
  pitch: 13,
  time: 24,
  length: 2.5,
  fadeIn: 2,
  fadeOut: 2,
  clone: 24,
};
/** From the middle to either end, on a phone. */
const MAX_DRAG_PX = 240;

type FixedKind = Exclude<ChangeKind, 'time' | 'clone' | 'fadeIn' | 'fadeOut'>;

const SCALES: Record<FixedKind, SliderScale> = {
  pitch: {
    min: MIN_SEMITONES,
    max: MAX_SEMITONES,
    zero: ORIGINAL_PITCH,
    step: 1,
  },
  length: {
    min: PERCENT * MIN_STRETCH,
    max: PERCENT * MAX_STRETCH,
    zero: PERCENT,
    step: LENGTH_STEP,
    // Twice as long is as far from the middle as half as long.
    even: {
      min: -LENGTH_POSITIONS,
      max: LENGTH_POSITIONS,
      toEven: (value) =>
        (value - PERCENT) / (value < PERCENT ? PER_SHORTER : PER_LONGER),
      fromEven: (position) =>
        PERCENT + position * (position < 0 ? PER_SHORTER : PER_LONGER),
    },
  },
  volume: {
    min: MIN_CLIP_GAIN_DB,
    max: MAX_CLIP_GAIN_DB,
    zero: 0,
    step: 1,
  },
  crush: AMOUNT_SCALE,
  tone: AMOUNT_SCALE,
  echo: AMOUNT_SCALE,
  space: AMOUNT_SCALE,
};

const makeTimeScale = (max: number): SliderScale => ({
  min: -max,
  max,
  zero: 0,
  step: 1,
});

export function getScale(kind: ChangeKind, measure: Measure): SliderScale {
  switch (kind) {
    case 'time':
      // Off the beat, it is to put right what was played a little off.
      return makeTimeScale(
        measure.isOnBeat ? getReach(measure, MAX_HALF_BEATS) : MAX_MOMENTS,
      );
    case 'clone':
      return makeTimeScale(
        getReach(measure, measure.isOnBeat ? MAX_HALF_BEATS : MAX_MOMENTS),
      );
    case 'fadeIn':
    case 'fadeOut':
      return makeFadeScale(measure.seconds);
    default:
      return SCALES[kind];
  }
}

/** So far that a copy can go right after the part. */
function getReach({ isOnBeat, beat, reach }: Measure, least: number): number {
  const step = isOnBeat ? beat / 2 : FINE_MOVE_S;
  return Math.max(least, Math.ceil(reach / step));
}

function makeFadeScale(seconds: number): SliderScale {
  const max = Math.max(seconds, 2 * MIN_FADE_S);
  const range = max - MIN_FADE_S;
  const last = FADE_POSITIONS - 1;
  return {
    min: 0,
    max,
    zero: 0,
    step: FADE_STEP_S,
    even: {
      min: 0,
      max: FADE_POSITIONS,
      // The first step is the shortest fade there is.
      toEven: (value) =>
        value < MIN_FADE_S
          ? 0
          : 1 + last * Math.sqrt((value - MIN_FADE_S) / range),
      fromEven: (position) =>
        position < 1 ? 0 : MIN_FADE_S + range * ((position - 1) / last) ** 2,
    },
  };
}

/** Where a finger gets to that went so many pixels up or to the right. */
export function dragValue(
  mode: EditMode,
  measure: Measure,
  from: number,
  distance: number,
): number {
  const scale = getScale(mode, measure);
  const { min, max, even } = scale;
  const ends = even ?? { min, max };
  const steps = (ends.max - Math.max(0, ends.min)) / (even ? 1 : scale.step);
  const pxPerStep = Math.min(PX_PER_STEP[mode], MAX_DRAG_PX / steps);
  if (!even) {
    return toStep(scale, from + (distance / pxPerStep) * scale.step);
  }
  const position = even.toEven(from) + distance / pxPerStep;
  if (position >= even.max) return max;
  return toStep(scale, even.fromEven(Math.max(even.min, position)));
}

/** Whole half beats, so that a few ms do not add up. */
export function toTimeSteps(
  seconds: number,
  isOnBeat: boolean,
  beat: number,
): number {
  return isOnBeat ? Math.round((2 * seconds) / beat) : seconds / FINE_MOVE_S;
}

/** The step next to a value, within the scale. */
export function toStep(scale: SliderScale, value: number): number {
  return limitTo(scale, Math.round(value / scale.step) * scale.step);
}

export function limitTo({ min, max }: SliderScale, value: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Beside the slider, where there is little room. */
export function formatChange(
  kind: ChangeKind,
  value: number,
  { isOnBeat }: Pick<Measure, 'isOnBeat'>,
): string {
  switch (kind) {
    case 'pitch':
      return formatSigned(value);
    case 'length':
      return formatLength(value);
    case 'volume':
      return formatDb(value);
    case 'time':
    case 'clone':
      return isOnBeat ? formatBeats(value) : formatMoments(value);
    case 'fadeIn':
    case 'fadeOut':
      return formatSeconds(value);
    case 'crush':
    case 'tone':
    case 'echo':
    case 'space':
      return formatAmount(value);
  }
}

/** Above the finger, where nothing else says what it is about. */
export function sayChange(
  kind: ChangeKind,
  value: number,
  { isOnBeat }: Pick<Measure, 'isOnBeat'>,
): string {
  const text = formatChange(kind, value, { isOnBeat });
  if (kind === 'pitch') {
    return `${text} ${Math.abs(value) === 1 ? 'semitone' : 'semitones'}`;
  }
  if (value !== 0) return text;
  switch (kind) {
    case 'time':
      return 'Where it was';
    case 'clone':
      return 'No copy';
    case 'fadeIn':
    case 'fadeOut':
      return 'No fade';
    default:
      return text;
  }
}

export function formatDb(db: number): string {
  // Pieces of a fade are between two steps.
  return `${formatSigned(Math.round(db))} dB`;
}

export function formatLength(percent: number): string {
  return `${Math.round(percent)} %`;
}

export function formatSigned(value: number): string {
  if (value === 0) return '0';
  return value > 0 ? `+${value}` : `−${-value}`;
}

function formatSeconds(seconds: number): string {
  if (seconds === 0) return '0 s';
  return `${seconds.toFixed(seconds < 1 ? 2 : 1)} s`;
}

function formatBeats(halfBeats: number): string {
  const halves = Math.round(Math.abs(halfBeats));
  if (halves === 0) return '0';
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1 ? '½' : '';
  const sign = halfBeats > 0 ? '+' : '−';
  return `${sign}${whole || ''}${half} ${halves > 2 ? 'beats' : 'beat'}`;
}

function formatMoments(moments: number): string {
  const ms = Math.round(moments * MS_PER_MOMENT);
  return ms === 0 ? '0' : `${formatSigned(ms)} ms`;
}
