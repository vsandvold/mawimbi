// What was selected last in the edit sheet. It stays when the sheet closes, so
// that one can ask the agent about "this note" (spec 013, decision 6).

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type NoteAddress } from '../arrange/noteSelection';
import { type TrackId } from '../tracks/types';

export type KeptSelection =
  | { kind: 'song'; start: number; end: number }
  | { kind: 'track'; trackId: TrackId }
  | { kind: 'notes'; trackId: TrackId; notes: NoteAddress[] };

const _keptSelection = signal<KeptSelection | null>(null);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  keptSelection: _keptSelection as ReadonlySignal<KeptSelection | null>,
};

export function getKeptSelection(): KeptSelection | null {
  return _keptSelection.value;
}

export function keepSelection(selection: KeptSelection | null): void {
  _keptSelection.value = selection;
}
