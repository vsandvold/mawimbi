// How far an effect goes, in which steps, and how to say it. The same for a
// part, a track and the whole mix.

import { MAX_EFFECT_AMOUNT, MIN_EFFECT_AMOUNT } from '../tracks/EffectsChain';
import { type SliderScale } from './DrawerSlider';

/** What a tap at the end of a slider changes. */
const AMOUNT_STEP = 5;

export const AMOUNT_SCALE: SliderScale = {
  min: MIN_EFFECT_AMOUNT,
  max: MAX_EFFECT_AMOUNT,
  zero: MIN_EFFECT_AMOUNT,
  snap: Math.round,
};

/** To the next multiple of a step, also from in between two. */
export function stepAmount(amount: number, direction: -1 | 1): number {
  const steps = amount / AMOUNT_STEP;
  const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return Math.min(
    MAX_EFFECT_AMOUNT,
    Math.max(MIN_EFFECT_AMOUNT, next * AMOUNT_STEP),
  );
}

export function formatAmount(amount: number): string {
  return String(Math.round(amount));
}
