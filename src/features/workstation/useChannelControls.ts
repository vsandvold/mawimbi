import { useEffect } from 'react';
import { useTrackService } from '../tracks/useTrackService';
import { DEFAULT_VOLUME, type TrackId } from '../tracks/types';
import {
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_VOLUME,
} from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { setTrackInFocus } from '../selection/trackInFocus';

export function useChannelControls(trackId: TrackId) {
  const trackHook = useTrackService();
  const edit = useProjectEdit();
  const trackSignals = trackHook.getSignals(trackId);
  const volume = trackSignals?.volume.value ?? DEFAULT_VOLUME;
  const mute = trackSignals?.mute.value ?? false;
  const solo = trackSignals?.solo.value ?? false;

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
    trackHook.focusTrack(trackId);
    // What one touches here is what one wants to edit next.
    setTrackInFocus(trackId);
  };

  const endFocus = () => {
    trackHook.unfocusTrack(trackId);
  };

  // The channel can unmount while the pointer is still down (sheet closed
  // via a keyboard-activated toggle, track removed) — no pointerup would
  // ever reach the wrapper then, so the hook itself must release the
  // focus. unfocusTrack is idempotent, so this is a no-op when the
  // interaction ended normally.
  useEffect(() => {
    return () => trackHook.unfocusTrack(trackId);
    // trackHook delegates to stable module functions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId]);

  // Live update for immediate audio feedback while dragging — not
  // persisted. A drag that is interrupted, also by the sheet closing, ends
  // with the volume from before it (`onCancel` of the slider).
  const updateVolume = (value: number) => {
    if (trackSignals) {
      trackSignals.volume.value = value;
    }
  };

  // Persists once per gesture (fader release), like the effects sliders —
  // not per tick, so a drag doesn't spam undo history or autosave.
  const commitVolume = (value: number) => {
    edit([[SET_TRACK_VOLUME, { trackId, volume: value }]]);
  };

  // Each transition is a discrete click (not a drag), so it commits
  // immediately — no separate live/commit split like volume or effects.
  // One command carrying both fields, even though only one changes for
  // most transitions: the solo→mute leg changes both mute and solo in the
  // same click, and two separate edits would push two undo-stack
  // entries for one gesture — needing two undos to reverse it.
  const cycleState = () => {
    if (!trackSignals) return;

    const [nextMute, nextSolo] = mute
      ? [false, false] // mute → on
      : solo
        ? [true, false] // solo → mute
        : [false, true]; // on → solo

    trackSignals.mute.value = nextMute;
    trackSignals.solo.value = nextSolo;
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
