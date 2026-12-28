import { type ReadonlySignal } from '@preact/signals-react';
import { useCallback, useSyncExternalStore } from 'react';

/**
 * The value of a signal as a plain value, which the React Compiler can see
 * change. Without a signal, for example of a track that is gone, it is
 * undefined.
 */
export function useSignalValue<T>(signal: ReadonlySignal<T>): T;
export function useSignalValue<T>(
  signal: ReadonlySignal<T> | undefined,
): T | undefined;
export function useSignalValue<T>(signal: ReadonlySignal<T> | undefined) {
  const subscribe = useCallback(
    (onChange: () => void) => signal?.subscribe(onChange) ?? noop,
    [signal],
  );
  return useSyncExternalStore(subscribe, () => signal?.peek());
}

const noop = () => {};
