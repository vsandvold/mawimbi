import { useSignals } from '@preact/signals-react/runtime';
import { getHint, signals } from './gestureHints';
import { type FocusSheet } from './timelineTrackTier';

export function useGestureHint(sheet: FocusSheet): string | null {
  useSignals();
  return getHint(sheet, signals.usedGestures.value);
}
