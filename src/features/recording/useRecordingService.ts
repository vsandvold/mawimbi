// useRecordingService — React hook that bridges RecordingService signals to components.
//
// Same pattern as usePlaybackService: reactive state via getters, actions
// as callbacks. Components never see signals directly.

import { useSignals } from '@preact/signals-react/runtime';
import { useContext } from 'react';
import { useSignalValue } from '../../shared/hooks/useSignalValue';
import { AudioServiceContext } from '../audio/useAudioService';
import type RecordingService from './RecordingService';
import { type RecordingState } from './RecordingService';

export function useRecordingService() {
  useSignals();
  const service = useContext(AudioServiceContext).recordingService;

  return {
    // --- Reactive state (getters → lazy signal subscription via signals accessor) ---

    get recordingState(): RecordingState {
      return service.signals.recordingState.value;
    },
    get isCountingIn(): boolean {
      return service.signals.isCountingIn.value;
    },
    get isRecording(): boolean {
      return service.signals.isRecording.value;
    },
    get isTransportLocked(): boolean {
      return service.isTransportLocked();
    },
    get isArmed(): boolean {
      return service.isArmed();
    },
    get isIdle(): boolean {
      return service.isIdle();
    },
    get isActivelyRecording(): boolean {
      return service.isActivelyRecording();
    },
    get isMonitoring(): boolean {
      return service.signals.isMonitoring.value;
    },
    get monitorVolume(): number {
      return service.signals.monitorVolume.value;
    },

    // --- State machine transitions ---

    arm: () => service.arm(),
    disarm: () => service.disarm(),
    startRecording: () => service.startRecording(),
    stopRecording: () => service.stopRecording(),
    toggleArm: () => service.toggleArm(),
    startCountIn: () => service.startCountIn(),
    stopCountIn: () => service.stopCountIn(),
    enableMonitoring: () => service.enableMonitoring(),
    disableMonitoring: () => service.disableMonitoring(),
    setMonitorVolume: (value: number) => service.setMonitorVolume(value),
    shouldWarnMonitoringLatency: () => service.shouldWarnMonitoringLatency(),

    // --- Microphone management ---

    prepareMicrophone: () => service.prepareMicrophone(),
    closeMicrophone: () => service.closeMicrophone(),
    getLoudness: () => service.getLoudness(),
    createMagnitudeSource: () => service.createMagnitudeSource(),
    getMicrophoneSource: () => service.getMicrophoneSource(),

    // --- Overdub recording ---

    startOverdubRecording: () => service.startOverdubRecording(),
    stopOverdubRecording: () => service.stopOverdubRecording(),
    isOverdubRecording: () => service.isOverdubRecording(),
    getRecordingStartTime: () => service.getRecordingStartTime(),

    // --- Reset ---

    reset: () => service.reset(),
  };
}

type RecordingCommands = Pick<
  RecordingService,
  | 'arm'
  | 'enableMonitoring'
  | 'disableMonitoring'
  | 'setMonitorVolume'
  | 'shouldWarnMonitoringLatency'
>;

const useSignalsOfRecording = () =>
  useContext(AudioServiceContext).recordingService.signals;

/** The same object for as long as the app runs. It has nothing to render. */
export const useRecordingCommands = (): RecordingCommands =>
  useContext(AudioServiceContext).recordingService;

export const useRecordingState = (): RecordingState =>
  useSignalValue(useSignalsOfRecording().recordingState);

export const useIsServiceCountingIn = (): boolean =>
  useSignalValue(useSignalsOfRecording().isCountingIn);

export const useIsServiceRecording = (): boolean =>
  useSignalValue(useSignalsOfRecording().isRecording);

export const useIsMonitoring = (): boolean =>
  useSignalValue(useSignalsOfRecording().isMonitoring);

export const useMonitorVolume = (): number =>
  useSignalValue(useSignalsOfRecording().monitorVolume);

export function useIsTransportLocked(): boolean {
  const state = useRecordingState();
  const isCountingIn = useIsServiceCountingIn();
  return state === 'recording' || isCountingIn;
}
