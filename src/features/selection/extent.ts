// How much is selected while the edit sheet is open: a note, a phrase, a
// section or everything (spec 014, decision 1). Of what, `trackInFocus` says.
//
// Only a pinch, a tap on the path, and going to or from the mix change it. So
// an edit that makes a phrase longer leaves it a phrase.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type Extent, SECTION_BEATS } from './parts';

const DEFAULT_EXTENT: Extent = { width: 'note', beats: SECTION_BEATS };

const _extent = signal<Extent>(DEFAULT_EXTENT);
const _sectionShift = signal(0);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  extent: _extent as ReadonlySignal<Extent>,
  sectionShift: _sectionShift as ReadonlySignal<number>,
};

export function getExtent(): Extent {
  return _extent.value;
}

/** The same object as long as it says the same. */
export function setExtent({ width, beats }: Extent): void {
  const current = _extent.value;
  if (current.width === width && current.beats === beats) return;
  _extent.value = { width, beats };
}

/** On which beat sections begin. Songs do not always start their parts on 1. */
export function shiftSections(toBeat: number): void {
  _sectionShift.value = toBeat;
}

export function resetExtent(): void {
  _extent.value = DEFAULT_EXTENT;
  _sectionShift.value = 0;
}
