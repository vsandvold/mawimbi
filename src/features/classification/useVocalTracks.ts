import { useMemo } from 'react';
import { type Track } from '../tracks/types';
import { resolveInstrument } from './resolveInstrument';
import { useClassificationService } from './useClassificationService';

/** The tracks with lyrics. The same array until one of them changes. */
export function useVocalTracks(tracks: Track[]): Track[] {
  const { classifications } = useClassificationService();
  return useMemo(
    () =>
      tracks.filter((track) => {
        const found = classifications.get(track.trackId)?.result;
        return resolveInstrument(track, found) === 'vocals';
      }),
    [tracks, classifications],
  );
}
