import { useSignals } from '@preact/signals-react/runtime';
import { keepSelection, signals } from './keptSelection';

const forget = () => keepSelection(null);

export function useKeptSelection() {
  useSignals();
  return { selection: signals.keptSelection.value, forget };
}
