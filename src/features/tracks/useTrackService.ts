// useTrackService — React hook that bridges TrackService signals to components.
//
// Provides reactive track state (mutedTracks, focusedTracks) and callbacks
// for track creation, signal management, and audio retrieval.

import { useSignals } from '@preact/signals-react/runtime';
import { useContext } from 'react';
import { AudioServiceContext } from '../audio/useAudioService';
import {
  signals as focusSignals,
  focusTrack,
  unfocusTrack,
} from './focusSignals';
import { type Clip } from './clips';
import { type CurvePoint, type TrackCurvePoints } from './curves';
import { type EffectAmounts } from './EffectsChain';
import { type EchoSync } from './echoSync';
import { type NoteSound } from './soundNote';
import { type TrackPersistedControls } from './TrackService';
import { type Track, type TrackId } from './types';

export function useTrackService() {
  useSignals();
  const service = useContext(AudioServiceContext).trackService;

  return {
    // --- Reactive state (getters → lazy signal subscription via signals accessor) ---

    get mutedTracks(): TrackId[] {
      return service.signals.mutedTracks.value;
    },
    get mixEffects(): EffectAmounts {
      return service.signals.mixEffects.value;
    },
    get focusedTracks(): TrackId[] {
      return focusSignals.focusedTracks.value;
    },
    get dragTargetTrackId(): TrackId | null {
      return focusSignals.dragTargetTrackId.value;
    },

    /** The sound that a track has now, and whether another is on its way. */
    getPitchState: (trackId: TrackId) => service.signals.pitch(trackId)?.value,

    /** What the track plays now, and whether notes of it are on their way. */
    getPiecesState: (trackId: TrackId) =>
      service.signals.pieces(trackId)?.value,

    // --- Focus actions ---

    focusTrack,
    unfocusTrack,
    setAlone: (trackId: TrackId | null) => service.setAlone(trackId),

    setMixEffects: (amounts: EffectAmounts) => service.setMixEffects(amounts),

    // --- Track creation ---

    createTrack: (arrayBuffer: ArrayBuffer) => service.createTrack(arrayBuffer),
    createRecordedTrack: (audioBuffer: AudioBuffer, startTime: number) =>
      service.createRecordedTrack(audioBuffer, startTime),
    restoreTrack: (
      trackId: string,
      arrayBuffer: ArrayBuffer,
      startTime: number,
      persisted?: TrackPersistedControls,
    ) => service.restoreTrack(trackId, arrayBuffer, startTime, persisted),

    // --- Signal management ---

    getSignals: (trackId: TrackId) => service.getSignals(trackId),
    createSignals: (
      trackId: TrackId,
      initialVolume?: number,
      effects?: EffectAmounts,
      mute?: boolean,
      solo?: boolean,
      echoSync?: EchoSync | null,
    ) =>
      service.createSignals(
        trackId,
        initialVolume,
        effects,
        mute,
        solo,
        echoSync,
      ),
    disposeSignals: (trackId: TrackId) => service.disposeSignals(trackId),

    // --- Track data retrieval ---

    retrieveAudioBuffer: (trackId: string) =>
      service.retrieveAudioBuffer(trackId),
    retrieveNormalizationGainDb: (trackId: string) =>
      service.retrieveNormalizationGainDb(trackId),
    retrieveInitialVolume: (trackId: string) =>
      service.retrieveInitialVolume(trackId),
    getTotalTime: (tracks: Track[]) => service.getTotalTime(tracks),

    // --- Audio engine ---

    retrieveChannel: (trackId: string) => service.retrieveChannel(trackId),
    recreateChannel: (
      trackId: string,
      pitchSemitones?: number,
      clips?: Clip[],
      isVoice?: boolean,
    ) => service.recreateChannel(trackId, pitchSemitones, clips, isVoice),
    setClips: (trackId: TrackId, clips: Clip[]) =>
      service.setClips(trackId, clips),
    setCurves: (trackId: TrackId, points: TrackCurvePoints) =>
      service.setCurves(trackId, points),
    setMixCurve: (points: readonly CurvePoint[]) => service.setMixCurve(points),
    setPitch: (trackId: TrackId, semitones: number) =>
      service.setPitch(trackId, semitones),
    setVoice: (trackId: TrackId, isVoice: boolean) =>
      service.setVoice(trackId, isVoice),

    soundNote: (trackId: TrackId, note: NoteSound) =>
      service.soundNote(trackId, note),

    // --- Cleanup ---

    deleteChannel: (trackId: string) => service.deleteChannel(trackId),
    reset: () => service.reset(),
  };
}
