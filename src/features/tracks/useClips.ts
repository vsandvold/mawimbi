import { useMemo } from 'react';
import { getClips, type Clip } from './clips';
import { type Track } from './types';

const NO_CLIPS: Clip[] = [];

/** The clips of a track. The same array until they change. */
export function useClips(track: Track | null): Clip[] {
  const { startTime = 0, duration, clips } = track ?? {};
  const hasTrack = track !== null;
  return useMemo(
    () => (hasTrack ? getClips({ startTime, duration, clips }) : NO_CLIPS),
    [hasTrack, startTime, duration, clips],
  );
}
