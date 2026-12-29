import { useSignals } from '@preact/signals-react/runtime';
import { useEffect, useRef } from 'react';
import { type Track, type TrackId } from '../tracks/types';
import { resetExtent } from './extent';
import { keepSelection } from './keptSelection';
import { resetLoop } from './loopMode';
import {
  getTrackInFocus,
  replaceTrackInFocus,
  resetFocus,
  signals,
} from './trackInFocus';

/** React's access to the signal in `trackInFocus`. */
export function useTrackInFocus() {
  useSignals();
  return {
    get trackInFocus(): TrackId | null {
      return signals.trackInFocus.value;
    },
    get isMixInFocus(): boolean {
      return signals.isMixInFocus.value;
    },
  };
}

/**
 * Sees to it that a project with tracks has one in focus: the newest, when it
 * opens, when a track is added, and when the one in focus is gone. The mix stays
 * selected meanwhile, which it is from the beginning.
 */
export function useKeepTrackInFocus(tracks: Track[]): void {
  const knownRef = useRef<readonly TrackId[]>([]);
  useEffect(() => {
    const trackIds = tracks.map(({ trackId }) => trackId);
    const newest = trackIds.at(-1) ?? null;
    const current = getTrackInFocus();
    const isGone = current === null || !trackIds.includes(current);
    const isAdded = newest !== null && !knownRef.current.includes(newest);
    // Undo of the newest one makes another the last, which is not new.
    knownRef.current = [...new Set([...knownRef.current, ...trackIds])];
    if (isGone || isAdded) replaceTrackInFocus(newest);
  }, [tracks]);
  useEffect(
    () => () => {
      resetFocus();
      keepSelection(null);
      resetExtent();
      resetLoop();
    },
    [],
  );
}
