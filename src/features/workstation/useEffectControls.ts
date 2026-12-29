import {
  EFFECT_ORDER,
  MIN_EFFECT_AMOUNT,
  type EffectAmounts,
  type EffectId,
} from '../tracks/EffectsChain';
import { resolveEchoSync, type EchoSubdivision } from '../tracks/echoSync';
import { type TrackTempo } from '../rhythm/tempo';
import { type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import {
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import {
  clearTrackPreview,
  requestTrackPreview,
} from '../analysis/previewOverlayRegistry';
import { useAmountDrag } from './useAmountDrag';

// `tempo` and `echoSubdivision` come from the track record rather than being
// read here, for two reasons: the drawer's tempo and the subdivision
// control then resolve "does this track have a tempo" from the same
// `selectConfidentTempo` call on the same data (#560's coordination note),
// and the committed subdivision is plain project state — the signal this
// hook writes is the audio engine's copy, not a second source of truth for
// what the control should show.
export function useEffectControls(
  trackId: TrackId,
  tempo?: TrackTempo | undefined,
  echoSubdivision?: EchoSubdivision | undefined,
) {
  const trackHook = useTrackService();
  const edit = useProjectEdit();
  const effects = trackHook.getSignals(trackId)?.effects;
  const amounts = Object.fromEntries(
    EFFECT_ORDER.map((id) => [id, effects?.[id].value ?? MIN_EFFECT_AMOUNT]),
  ) as EffectAmounts;
  const echoSync = resolveEchoSync(echoSubdivision, tempo);

  const hear = (effectId: EffectId, amount: number) => {
    // Not the signals from above: the track can be gone by now.
    const signals = trackHook.getSignals(trackId);
    if (signals) signals.effects[effectId].value = amount;
  };

  const controls = useAmountDrag(amounts, {
    hear: (effectId, amount) => {
      hear(effectId, amount);
      requestTrackPreview(
        trackId,
        { ...amounts, [effectId]: amount },
        echoSync,
      );
    },
    save: (effectId, amount) => {
      edit([[SET_TRACK_EFFECT, { trackId, effectId, amount }]]);
      // Not left to the change of the track: a drag that ends where it began
      // changes nothing, and its preview stayed on the screen (mawimbi#551).
      clearTrackPreview(trackId);
    },
    revert: (effectId, amount) => {
      hear(effectId, amount);
      clearTrackPreview(trackId);
    },
  });

  // One edit per tap (issue requirement 3). Tapping the active subdivision
  // passes `null`, which turns sync off and restores the fixed delay.
  //
  // The signal write is what the audio engine follows; the edit is what
  // persists and what undo reverses. Writing the signal here rather than
  // waiting for `useTrackControlsSync` to mirror the edit keeps the
  // echo's change on the same tick as the tap.
  const setEchoSubdivision = (subdivision: EchoSubdivision | null) => {
    const signals = trackHook.getSignals(trackId);
    if (signals) {
      signals.echoSync.value = resolveEchoSync(subdivision ?? undefined, tempo);
    }
    edit([[SET_TRACK_ECHO_SYNC, { trackId, subdivision }]]);
  };

  return { ...controls, setEchoSubdivision };
}
