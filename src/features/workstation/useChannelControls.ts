import { useEffect, useRef } from 'react';
import { focusTrack, unfocusTrack } from '../tracks/focusSignals';
import { useTrackCommands, useTrackLevels } from '../tracks/useTrackService';
import { DEFAULT_VOLUME, type TrackId } from '../tracks/types';
import {
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_VOLUME,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { setTrackInFocus } from './trackInFocus';

export function useChannelControls(trackId: TrackId) {
  const trackCommands = useTrackCommands();
  const levels = useTrackLevels(trackId);
  const edit = useProjectEdit();
  const volume = levels.volume ?? DEFAULT_VOLUME;
  const mute = levels.mute ?? false;
  const solo = levels.solo ?? false;
  const volumeDirtyRef = useRef(false);

  // Focus is driven purely by the pointer lifecycle (down → up/cancel/
  // lost capture), never by slider value events: Radix's onValueCommit
  // does not fire when an interaction ends without a value change (press
  // the thumb, release), which left the timeline focus stuck after a
  // plain fader tap. Deliberate tradeoff: keyboard volume changes (arrow
  // keys on the focused thumb) get no timeline lift — they have no
  // release event that could reliably clear it, and the pre-fix behavior
  // (focus from updateVolume) left keyboard focus stuck for the same
  // reason. Don't re-add startFocus to updateVolume.
  const startFocus = () => {
    focusTrack(trackId);
    // What one touches here is what one wants to edit next.
    setTrackInFocus(trackId);
  };

  const endFocus = () => {
    unfocusTrack(trackId);
  };

  // The channel can unmount while the pointer is still down (sheet closed
  // via a keyboard-activated toggle, track removed) — no pointerup would
  // ever reach the wrapper then, so the hook itself must release the
  // focus. unfocusTrack is idempotent, so this is a no-op when the
  // interaction ended normally.
  useEffect(() => {
    return () => unfocusTrack(trackId);
  }, [trackId]);

  // Live update for immediate audio feedback while dragging — not
  // persisted, so a drag that's abandoned mid-gesture never dirties
  // project state.
  const updateVolume = (value: number) => {
    const signals = trackCommands.getSignals(trackId);
    if (!signals) return;
    signals.volume.value = value;
    volumeDirtyRef.current = true;
  };

  // Persists once per gesture (fader release), like the effects sliders —
  // not per tick, so a drag doesn't spam undo history or autosave.
  const commitVolume = (value: number) => {
    volumeDirtyRef.current = false;
    edit([[SET_TRACK_VOLUME, { trackId, volume: value }]]);
  };

  // Safety net for a fader drag that ends without ever reaching the
  // slider's own release handler (see useEffectControls.ts's identical
  // pattern, #493) — without this, an audible, uncommitted volume change
  // silently never reaches project state and disappears on reload.
  useEffect(() => {
    return () => {
      if (!volumeDirtyRef.current) return;
      volumeDirtyRef.current = false;
      const signals = trackCommands.getSignals(trackId);
      if (!signals) return;
      edit([[SET_TRACK_VOLUME, { trackId, volume: signals.volume.value }]]);
    };
  }, [trackId, trackCommands, edit]);

  // Each transition is a discrete click (not a drag), so it commits
  // immediately — no separate live/commit split like volume or effects.
  // One command carrying both fields, even though only one changes for
  // most transitions: the solo→mute leg changes both mute and solo in the
  // same click, and two separate edits would push two undo-stack
  // entries for one gesture — needing two undos to reverse it.
  const cycleState = () => {
    const signals = trackCommands.getSignals(trackId);
    if (!signals) return;

    const [nextMute, nextSolo] = mute
      ? [false, false] // mute → on
      : solo
        ? [true, false] // solo → mute
        : [false, true]; // on → solo

    signals.mute.value = nextMute;
    signals.solo.value = nextSolo;
    edit([[SET_TRACK_MUTE_SOLO, { trackId, mute: nextMute, solo: nextSolo }]]);
  };

  return {
    volume,
    mute,
    solo,
    startFocus,
    endFocus,
    updateVolume,
    commitVolume,
    cycleState,
  };
}
