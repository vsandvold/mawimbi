// Which gestures of an open drawer were used once, so that a hint can name the
// next one (spec 014, decision 5). Remembered in the browser.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type FocusSheet } from './timelineTrackTier';

export type HintedGesture = 'pinch' | 'track' | 'swipe' | 'hold';

const STORAGE_KEY = 'mawimbi-used-gestures';

const HINTS: readonly { gesture: HintedGesture; text: string }[] = [
  { gesture: 'pinch', text: 'Pinch to select more or less' },
  { gesture: 'track', text: 'Swipe up or down at the right to change track' },
  { gesture: 'swipe', text: 'Swipe sideways for the next part' },
  { gesture: 'hold', text: 'Hold, then drag or pinch to change it' },
];
/** What the zoom shows is only selected in Edit, so far. */
const HINTED: Record<NonNullable<FocusSheet>, readonly HintedGesture[]> = {
  edit: ['pinch', 'track', 'swipe', 'hold'],
  effects: ['track'],
};

const _usedGestures = signal<ReadonlySet<HintedGesture>>(load());

// Narrow channel for reactive consumers (hooks)
export const signals = {
  usedGestures: _usedGestures as ReadonlySignal<ReadonlySet<HintedGesture>>,
};

export function markGestureUsed(gesture: HintedGesture): void {
  if (_usedGestures.value.has(gesture)) return;
  _usedGestures.value = new Set([..._usedGestures.value, gesture]);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([..._usedGestures.value]));
  } catch (error) {
    console.warn('[hints] Could not remember a gesture', error);
  }
}

/** The next one that was never used, or null once all were. */
export function getHint(
  sheet: FocusSheet,
  used: ReadonlySet<HintedGesture>,
): string | null {
  if (sheet === null) return null;
  const next = HINTS.find(
    ({ gesture }) => HINTED[sheet].includes(gesture) && !used.has(gesture),
  );
  return next?.text ?? null;
}

function load(): ReadonlySet<HintedGesture> {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? '[]',
    );
    return new Set(Array.isArray(stored) ? stored : []);
  } catch (error) {
    console.warn('[hints] Could not read which gestures were used', error);
    return new Set();
  }
}
