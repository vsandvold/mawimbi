// usePlaybackService — React hook that bridges PlaybackService signals to components.
//
// Components read reactive state (via getters) and call action callbacks.
// Signals are never exposed directly — this hook is the boundary between
// the signal-based service layer and the React component layer.
//
// Getters are lazy: a component only subscribes to the signals it actually
// reads during render. Getters also work in imperative contexts (event
// handlers, RAF callbacks) where they return the current value without
// subscribing.

import { useSignals } from '@preact/signals-react/runtime';
import { useContext } from 'react';
import { useSignalValue } from '../../shared/hooks/useSignalValue';
import { AudioServiceContext } from '../audio/useAudioService';
import type PlaybackService from './PlaybackService';
import { type PlaybackState } from './PlaybackService';

export function usePlaybackService() {
  useSignals();
  const service = useContext(AudioServiceContext).playbackService;

  return {
    // --- Reactive state (getters → lazy signal subscription via signals accessor) ---

    get playbackState(): PlaybackState {
      return service.signals.playbackState.value;
    },
    get isPlaying(): boolean {
      return service.signals.isPlaying.value;
    },
    get isStopped(): boolean {
      return service.signals.playbackState.value === 'stopped';
    },
    get transportTime(): number {
      return service.signals.transportTime.value;
    },
    get totalTime(): number {
      return service.signals.totalTime.value;
    },
    get commandEpoch(): number {
      return service.commandEpoch;
    },

    // --- State machine transitions ---

    play: () => service.play(),
    pause: () => service.pause(),
    stop: () => service.stop(),
    togglePlayback: () => service.togglePlayback(),
    rewind: () => service.rewind(),
    seekTo: (time: number) => service.seekTo(time),

    // --- Engine access (for animation loops and workflow coordination) ---

    getEngineTime: () => service.getEngineTime(),
    getHeardTime: () => service.getHeardTime(),
    getOutputDelay: () => service.getOutputDelay(),
    setEngineTime: (time: number) => service.setEngineTime(time),
    setTransportTime: (time: number) => service.setTransportTime(time),
    setTotalTime: (time: number) => service.setTotalTime(time),

    // --- Reset ---

    reset: () => service.reset(),
  };
}

type PlaybackCommands = Pick<
  PlaybackService,
  'play' | 'pause' | 'togglePlayback' | 'rewind' | 'seekTo'
>;

/** The same object for as long as the app runs. It has nothing to render. */
export const usePlaybackCommands = (): PlaybackCommands =>
  useContext(AudioServiceContext).playbackService;

export const useIsPlaying = (): boolean =>
  useSignalValue(
    useContext(AudioServiceContext).playbackService.signals.isPlaying,
  );
