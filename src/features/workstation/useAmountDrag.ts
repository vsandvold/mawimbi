import { useRef } from 'react';
import {
  MAX_EFFECT_AMOUNT,
  MIN_EFFECT_AMOUNT,
  type EffectAmounts,
  type EffectId,
} from '../tracks/EffectsChain';

/** What a tap at the end of a slider changes. */
const AMOUNT_STEP = 5;

type AmountActions = {
  /** At once, while it is dragged. Nothing is saved. */
  hear: (effectId: EffectId, amount: number) => void;
  save: (effectId: EffectId, amount: number) => void;
  /** Something came in between: back to what it was. */
  revert: (effectId: EffectId, amount: number) => void;
};

type Drag = { from: number; to: number };

/**
 * One edit for each drag, however many amounts are heard on the way, so that
 * one undo takes it back. Two fingers can drag two sliders.
 */
export function useAmountDrag(
  amounts: EffectAmounts,
  { hear, save, revert }: AmountActions,
) {
  const dragsRef = useRef(new Map<EffectId, Drag>());

  const endDrag = (effectId: EffectId): Drag | undefined => {
    const drag = dragsRef.current.get(effectId);
    dragsRef.current.delete(effectId);
    return drag;
  };

  return {
    amounts,
    drag: (effectId: EffectId, amount: number) => {
      const from = dragsRef.current.get(effectId)?.from ?? amounts[effectId];
      dragsRef.current.set(effectId, { from, to: amount });
      hear(effectId, amount);
    },
    commit: (effectId: EffectId) => {
      const drag = endDrag(effectId);
      if (drag) save(effectId, drag.to);
    },
    cancel: (effectId: EffectId) => {
      const drag = endDrag(effectId);
      if (drag) revert(effectId, drag.from);
    },
    step: (effectId: EffectId, direction: -1 | 1) => {
      const amount = getNextStep(amounts[effectId], direction);
      hear(effectId, amount);
      save(effectId, amount);
    },
  };
}

/** To the next multiple of a step, also from in between two. */
function getNextStep(amount: number, direction: -1 | 1): number {
  const steps = amount / AMOUNT_STEP;
  const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return Math.min(
    MAX_EFFECT_AMOUNT,
    Math.max(MIN_EFFECT_AMOUNT, next * AMOUNT_STEP),
  );
}
