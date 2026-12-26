import { useSignals } from '@preact/signals-react/runtime';
import {
  closeFlowTuning,
  setFlowTuningValue,
  signals,
  toggleFlowTuning,
} from './flowTuningSignals';

export function useFlowTuning() {
  useSignals();

  return {
    // Getters, so that a component subscribes only to what it reads.
    get params() {
      return signals.override.value;
    },
    get isOpen() {
      return signals.isOpen.value;
    },
    get echoTime() {
      return signals.echoTime.value;
    },
    toggle: toggleFlowTuning,
    close: closeFlowTuning,
    setValue: setFlowTuningValue,
  };
}
