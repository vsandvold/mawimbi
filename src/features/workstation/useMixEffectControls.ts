import { SET_MIX_EFFECT } from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { type EffectId } from '../tracks/EffectsChain';
import { useTrackService } from '../tracks/useTrackService';
import { useAmountDrag } from './useAmountDrag';

/** Like `useEffectControls`, for what comes after all tracks. */
export function useMixEffectControls() {
  const trackHook = useTrackService();
  const edit = useProjectEdit();
  const amounts = trackHook.mixEffects;
  const hear = (effectId: EffectId, amount: number) =>
    trackHook.setMixEffects({ ...amounts, [effectId]: amount });

  return useAmountDrag(amounts, {
    hear,
    save: (effectId, amount) => edit([[SET_MIX_EFFECT, { effectId, amount }]]),
    revert: hear,
  });
}
