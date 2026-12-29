import { useRef } from 'react';
import { type EffectAmounts, type EffectId } from '../tracks/EffectsChain';
import { stepAmount } from './effectAmounts';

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
      const amount = stepAmount(amounts[effectId], direction);
      hear(effectId, amount);
      save(effectId, amount);
    },
  };
}
