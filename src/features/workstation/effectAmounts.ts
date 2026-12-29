// How far an effect goes, and how to say it. The same for a
// part, a track and the whole mix.

import { MAX_EFFECT_AMOUNT, MIN_EFFECT_AMOUNT } from '../tracks/EffectsChain';
import { type SliderScale } from '../../shared/ui/slider';

export const AMOUNT_SCALE: SliderScale = {
  min: MIN_EFFECT_AMOUNT,
  max: MAX_EFFECT_AMOUNT,
  zero: MIN_EFFECT_AMOUNT,
  step: 1,
};

export function formatAmount(amount: number): string {
  return String(Math.round(amount));
}
