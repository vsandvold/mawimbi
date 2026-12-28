import { useSignals } from '@preact/signals-react/runtime';
import { setExtent, shiftSections, signals } from './extent';

/** React's access to the signals in `extent`. */
export function useExtent() {
  useSignals();
  return {
    extent: signals.extent.value,
    sectionShift: signals.sectionShift.value,
    setExtent,
    shiftSections,
  };
}
