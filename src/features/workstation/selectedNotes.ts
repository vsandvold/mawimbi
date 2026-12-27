// What the edit sheet has selected, for the picture and the song strip. Read
// on every frame, so each selection is one object until it changes.

import { signal } from '@preact/signals-react';
import { type TrackId } from '../tracks/types';

export type SelectedNotes = {
  /** `null` if it is a part of the whole song. */
  trackId: TrackId | null;
  /** In seconds of the song. */
  start: number;
  end: number;
  /** Whether it lights up in the picture. */
  isLit: boolean;
  /** Set if it is silent. `midi` is null for what has no pitch. */
  silent: { midi: number | null } | null;
};

const _selectedNotes = signal<SelectedNotes | null>(null);

/** `null` while the sheet is closed, or has nothing to select. */
export function getSelectedNotes(): SelectedNotes | null {
  return _selectedNotes.value;
}

export function setSelectedNotes(selected: SelectedNotes | null): void {
  _selectedNotes.value = selected;
}
