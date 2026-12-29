import { useSignals } from '@preact/signals-react/runtime';
import { signals, toggleLoop } from './loopMode';

/** React's access to the signal in `loopMode`. */
export function useLoopMode() {
  useSignals();
  return { isLoopOn: signals.isLoopOn.value, toggleLoop };
}
