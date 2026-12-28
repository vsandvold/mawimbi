// useZoom — React hook that bridges workstation signals to components.
//
// Provides reactive zoom state and zoom actions. Components read
// pixelsPerSecond and zoom limits without touching signals directly.

import { useSignals } from '@preact/signals-react/runtime';
import {
  MAX_PIXELS_PER_SECOND,
  MIN_PIXELS_PER_SECOND,
  signals as zoomSignals,
  zoomIn,
  zoomOut,
  setZoom,
} from './zoomSignals';

export function useZoom() {
  useSignals();

  return {
    // --- Reactive state (getters → lazy signal subscription via signals accessor) ---

    get pixelsPerSecond(): number {
      return zoomSignals.pixelsPerSecond.value;
    },
    get isMaxZoom(): boolean {
      return zoomSignals.pixelsPerSecond.value >= MAX_PIXELS_PER_SECOND;
    },
    get isMinZoom(): boolean {
      return zoomSignals.pixelsPerSecond.value <= MIN_PIXELS_PER_SECOND;
    },

    // --- Actions ---

    zoomIn,
    zoomOut,
    setZoom,
  };
}
