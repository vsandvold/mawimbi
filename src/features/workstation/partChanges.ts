// What one changes about a part in the drawers Edit and Effects (spec 014,
// decision 5): how far each goes, in which steps, and how to say it.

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

export type ChangeKind = 'pitch' | 'length' | 'volume' | 'time' | ClipEffectId;

/**
 * Semitones, percent of the recorded length, dB, steps in time (half beats, or
 * moments of `FINE_MOVE_S` off the beat), and amounts of effects.
 */
export type PartValues = Record<ChangeKind, number>;

/** While the sound of a change is being made, which can take seconds. */
export const CHANGING = 'changing…';

/** To put right what was played a little early or late. */
export const FINE_MOVE_S = 0.02;

const PERCENT = 100;
/** For a finger that holds the part. The slider is finer. */
const LENGTH_STEP = 5;
/** Four beats. */
const MAX_HALF_BEATS = 8;
/** Half a second. */
const MAX_MOMENTS = 25;
const MS_PER_MOMENT = 1000 * FINE_MOVE_S;

/** Steps of the slider on each side of the recorded length. */
const LENGTH_POSITIONS = 50;
const PER_SHORTER = (PERCENT - PERCENT * MIN_STRETCH) / LENGTH_POSITIONS;
const PER_LONGER = (PERCENT * MAX_STRETCH - PERCENT) / LENGTH_POSITIONS;

const SCALES: Record<Exclude<ChangeKind, 'time'>, SliderScale> = {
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
const ON_BEAT_SCALE = makeTimeScale(MAX_HALF_BEATS);
const OFF_BEAT_SCALE = makeTimeScale(MAX_MOMENTS);

export function getScale(kind: ChangeKind, isOnBeat: boolean): SliderScale {
  if (kind !== 'time') return SCALES[kind];
  return isOnBeat ? ON_BEAT_SCALE : OFF_BEAT_SCALE;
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
  isOnBeat: boolean,
): string {
  switch (kind) {
    case 'pitch':
      return formatSigned(value);
    case 'length':
      return formatLength(value);
    case 'volume':
      return formatDb(value);
    case 'time':
      return isOnBeat ? formatBeats(value) : formatMoments(value);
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
  isOnBeat: boolean,
): string {
  const text = formatChange(kind, value, isOnBeat);
  if (kind === 'pitch') {
    return `${text} ${Math.abs(value) === 1 ? 'semitone' : 'semitones'}`;
  }
  return kind === 'time' && value === 0 ? 'Where it was' : text;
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
