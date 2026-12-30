import { useEffect } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { type Track } from '../tracks/types';
import { getPart } from './getPart';

/** So that it does not compete with what the user has just done. */
const START_AFTER_MS = 500;

/**
 * Finds the notes of all tracks before a panel asks for them. That was a third
 * to a half of the time in which Edit opened (kb/performance.md).
 *
 * One track in each task, so that a tap in between does not have to wait for
 * the others. `getPart` keeps the result, and does nothing the second time.
 */
export function usePreparedParts(tracks: Track[]): void {
  const { trackAnalysis } = useAudioService();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prepareFrom = (index: number, delay: number) => {
      clearTimeout(timer);
      if (index >= tracks.length) return;
      timer = setTimeout(() => {
        const track = tracks[index];
        getPart(track, trackAnalysis.get(track.trackId));
        prepareFrom(index + 1, 0);
      }, delay);
    };
    const start = () => prepareFrom(0, START_AFTER_MS);
    start();
    const unsubscribe = tracks.map(({ trackId }) =>
      trackAnalysis.subscribe(trackId, start),
    );
    return () => {
      clearTimeout(timer);
      unsubscribe.forEach((stop) => stop());
    };
  }, [tracks, trackAnalysis]);
}
