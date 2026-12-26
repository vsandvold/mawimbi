import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { type Track } from '../tracks/types';
import { findBeats } from './findBeats';
import { selectBeatTrack } from './selectBeatTrack';

const NO_BEATS: readonly number[] = [];
const noop = () => {};

/** The beats of the project, in seconds. The same array until they change. */
export function useBeats(tracks: Track[]): readonly number[] {
  const { trackAnalysis } = useAudioService();
  const { trackId, startTime = 0 } = selectBeatTrack(tracks) ?? {};

  const subscribe = useCallback(
    (onChange: () => void) =>
      trackId ? trackAnalysis.subscribe(trackId, onChange) : noop,
    [trackAnalysis, trackId],
  );
  const rhythm = useSyncExternalStore(subscribe, () =>
    trackId ? trackAnalysis.getRhythm(trackId) : undefined,
  );

  return useMemo(
    () =>
      rhythm ? findBeats(rhythm).map((beat) => beat + startTime) : NO_BEATS,
    [rhythm, startTime],
  );
}
