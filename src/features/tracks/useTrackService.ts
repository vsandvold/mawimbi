// useTrackService — React hook that bridges TrackService signals to components.
//
// Provides reactive track state (mutedTracks, focusedTracks) and callbacks
// for track creation, signal management, and audio retrieval.

import { useSignals } from '@preact/signals-react/runtime';
import { useContext } from 'react';
import { useSignalValue } from '../../shared/hooks/useSignalValue';
import { AudioServiceContext } from '../audio/useAudioService';
import {
  signals as focusSignals,
  focusTrack,
  unfocusTrack,
} from './focusSignals';
import { type Clip } from './clips';
import { type EffectAmounts } from './EffectsChain';
import { type EchoSync } from './echoSync';
import type TrackService from './TrackService';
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

    // --- Track creation ---

    createTrack: (arrayBuffer: ArrayBuffer) => service.createTrack(arrayBuffer),
    createRecordedTrack: (
      audioBuffer: AudioBuffer,
      arrayBuffer: ArrayBuffer,
      startTime: number,
    ) => service.createRecordedTrack(audioBuffer, arrayBuffer, startTime),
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
    retrieveBlobUrl: (trackId: string) => service.retrieveBlobUrl(trackId),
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
    ) => service.recreateChannel(trackId, pitchSemitones, clips),
    setClips: (trackId: TrackId, clips: Clip[]) =>
      service.setClips(trackId, clips),
    setPitch: (trackId: TrackId, semitones: number) =>
      service.setPitch(trackId, semitones),

    // --- Cleanup ---

    deleteChannel: (trackId: string) => service.deleteChannel(trackId),
    reset: () => service.reset(),
  };
}

export const useMutedTracks = (): TrackId[] =>
  useSignalValue(
    useContext(AudioServiceContext).trackService.signals.mutedTracks,
  );

/** What the mixer shows of a track. Undefined once the track is gone. */
export function useTrackLevels(trackId: TrackId) {
  // The signals come from a map that changes without React knowing, so the
  // compiler must not keep the result of the lookup.
  'use no memo';
  const { trackService } = useContext(AudioServiceContext);
  const signals = trackService.getSignals(trackId);
  return {
    volume: useSignalValue(signals?.volume),
    mute: useSignalValue(signals?.mute),
    solo: useSignalValue(signals?.solo),
  };
}

type TrackCommands = Pick<TrackService, 'getSignals'>;

/** The same object for as long as the app runs. It has nothing to render. */
export const useTrackCommands = (): TrackCommands =>
  useContext(AudioServiceContext).trackService;
