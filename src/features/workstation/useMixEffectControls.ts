import { useEffect, useRef } from 'react';
import {
  type EditCommand,
  SET_MIX_EFFECT,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { type EffectId } from '../tracks/EffectsChain';
import { useTrackService } from '../tracks/useTrackService';

/** Like `useEffectControls`, for what comes after all tracks. */
export function useMixEffectControls() {
  const trackHook = useTrackService();
  const edit = useProjectEdit();
  const amounts = trackHook.mixEffects;
  const latestRef = useRef(amounts);
  latestRef.current = amounts;
  const dirtyRef = useRef(new Set<EffectId>());

  /** Heard at once, but not saved until the slider is let go. */
  const updateAmount = (effectId: EffectId, amount: number) => {
    dirtyRef.current.add(effectId);
    trackHook.setMixEffects({ ...amounts, [effectId]: amount });
  };

  const commitAmount = (effectId: EffectId, amount: number) => {
    dirtyRef.current.delete(effectId);
    edit([[SET_MIX_EFFECT, { effectId, amount }]]);
  };

  // The drawer can close, or go to a track, before the slider is let go.
  useEffect(() => {
    const dirty = dirtyRef.current;
    return () => {
      const commands = [...dirty].map((effectId): EditCommand => [
        SET_MIX_EFFECT,
        { effectId, amount: latestRef.current[effectId] },
      ]);
      dirty.clear();
      if (commands.length > 0) edit(commands);
    };
    // edit is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { amounts, updateAmount, commitAmount };
}
