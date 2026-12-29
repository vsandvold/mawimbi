// Whether Play repeats the selected part, while Edit or Effects is open. It
// stays as the user left it for as long as the project is open.

import { signal, type ReadonlySignal } from '@preact/signals-react';

const _isLoopOn = signal(false);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  isLoopOn: _isLoopOn as ReadonlySignal<boolean>,
};

export function isLoopOn(): boolean {
  return _isLoopOn.value;
}

export function toggleLoop(): void {
  _isLoopOn.value = !_isLoopOn.value;
}

export function resetLoop(): void {
  _isLoopOn.value = false;
}
