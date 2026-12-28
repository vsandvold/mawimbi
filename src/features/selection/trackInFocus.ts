// The one track that is edited: by the effects and the edit sheet, and changed
// by the swipe at the beam (spec 013, N6). It changes nothing one hears.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type TrackId } from '../tracks/types';

export type TrackStep = 'previous' | 'next';

const _trackInFocus = signal<TrackId | null>(null);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  trackInFocus: _trackInFocus as ReadonlySignal<TrackId | null>,
};

// Plain getter for non-reactive consumers (tests, workflows)
export function getTrackInFocus(): TrackId | null {
  return _trackInFocus.value;
}

export function setTrackInFocus(trackId: TrackId | null): void {
  _trackInFocus.value = trackId;
}

/**
 * The track before or after the one in focus, or `null` at the ends. `trackIds`
 * are in the order of the track list, oldest first, so the next one is newer.
 */
export function getNeighbourTrack(
  trackIds: readonly TrackId[],
  step: TrackStep,
): TrackId | null {
  const index = trackIds.indexOf(_trackInFocus.value ?? '');
  if (index === -1) return null;
  return trackIds[step === 'next' ? index + 1 : index - 1] ?? null;
}

/** Stays where it is at the ends. */
export function stepTrackInFocus(
  trackIds: readonly TrackId[],
  step: TrackStep,
): void {
  const neighbour = getNeighbourTrack(trackIds, step);
  if (neighbour !== null) _trackInFocus.value = neighbour;
}
