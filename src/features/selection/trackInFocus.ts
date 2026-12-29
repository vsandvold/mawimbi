// The one track that is edited: by the effects and the edit sheet, and changed
// by the swipe at the beam (spec 013, N6). It changes nothing one hears.
//
// While editing, the whole mix is one stop more (spec 014, goal 6): the first
// one, and the one that a project opens with. The track is kept meanwhile, for
// whoever needs one.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type TrackId } from '../tracks/types';

export type TrackStep = 'previous' | 'next';

export const WHOLE_MIX = Symbol('whole mix');
/** What the swipe goes to. */
export type FocusStop = TrackId | typeof WHOLE_MIX;

const _trackInFocus = signal<TrackId | null>(null);
const _isMixInFocus = signal(true);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  trackInFocus: _trackInFocus as ReadonlySignal<TrackId | null>,
  isMixInFocus: _isMixInFocus as ReadonlySignal<boolean>,
};

// Plain getters for non-reactive consumers (tests, workflows)
export function getTrackInFocus(): TrackId | null {
  return _trackInFocus.value;
}

export function isMixInFocus(): boolean {
  return _isMixInFocus.value;
}

export function setTrackInFocus(trackId: TrackId | null): void {
  _trackInFocus.value = trackId;
  _isMixInFocus.value = false;
}

/** Another one is the track to edit now. Whoever is at the mix stays there. */
export function replaceTrackInFocus(trackId: TrackId | null): void {
  _trackInFocus.value = trackId;
}

/** As when a project opens. */
export function resetFocus(): void {
  _trackInFocus.value = null;
  _isMixInFocus.value = true;
}

/** The mix only counts where it is one of the stops. */
export function getStopInFocus(stops: readonly FocusStop[]): FocusStop | null {
  return _isMixInFocus.value && stops.includes(WHOLE_MIX)
    ? WHOLE_MIX
    : _trackInFocus.value;
}

/**
 * The stop before or after the one in focus, or `null` at the ends. `stops` are
 * in the order of the track list, oldest first, so the next one is newer. The
 * mix comes before all of them.
 */
export function getNeighbourStop(
  stops: readonly FocusStop[],
  step: TrackStep,
): FocusStop | null {
  const current = getStopInFocus(stops);
  const index = current === null ? -1 : stops.indexOf(current);
  if (index === -1) return null;
  return stops[step === 'next' ? index + 1 : index - 1] ?? null;
}

/** Stays where it is at the ends. */
export function stepFocus(stops: readonly FocusStop[], step: TrackStep): void {
  const neighbour = getNeighbourStop(stops, step);
  if (neighbour === WHOLE_MIX) _isMixInFocus.value = true;
  else if (neighbour !== null) setTrackInFocus(neighbour);
}
