// How much is selected while the edit sheet is open: a note, a phrase, a
// section or everything (spec 014, decision 1). Of what, `trackInFocus` says.
//
// Only the zoom, and going to or from the mix, change it. So
// an edit that makes a phrase longer leaves it a phrase.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type Extent, SECTION_BEATS } from './parts';

const DEFAULT_EXTENT: Extent = { width: 'note', beats: SECTION_BEATS };

const _extent = signal<Extent>(DEFAULT_EXTENT);
const _sectionShift = signal(0);
/** How much was in view when the zoom chose it. */
let chosenAt: number | null = null;
let settled: { extent: Extent; history: number } | null = null;

// Narrow channel for reactive consumers (hooks)
export const signals = {
  extent: _extent as ReadonlySignal<Extent>,
  sectionShift: _sectionShift as ReadonlySignal<number>,
};

export function getExtent(): Extent {
  return _extent.value;
}

/**
 * The same object as long as it says the same. `history` is how many seconds
 * were in view.
 */
export function setExtent({ width, beats }: Extent, history: number): void {
  chosenAt = history;
  const current = _extent.value;
  if (current.width === width && current.beats === beats) return;
  _extent.value = { width, beats };
}

/** Whether the view is still the one that this kind of part was chosen for. */
export function isChosenFor(history: number): boolean {
  return chosenAt === history;
}

/** The view was brought to where `history` seconds show all of a part. */
export function settleExtent(history: number): void {
  settled = { extent: _extent.value, history };
}

/** How much of the song shows this kind of part, if the view was settled. */
export function getSettledHistory(): number | null {
  return settled?.extent === _extent.value ? settled.history : null;
}

/** On which beat sections begin. Songs do not always start their parts on 1. */
export function shiftSections(toBeat: number): void {
  _sectionShift.value = toBeat;
}

export function resetExtent(): void {
  chosenAt = null;
  settled = null;
  _extent.value = DEFAULT_EXTENT;
  _sectionShift.value = 0;
}
