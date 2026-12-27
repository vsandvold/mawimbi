import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { arrangeTimes } from '../arrange/arrangeTimes';
import { useAudioService } from '../audio/useAudioService';
import { type Track } from '../tracks/types';
import { useClips } from '../tracks/useClips';
import { findBeats } from './findBeats';
import { selectBeatTrack } from './selectBeatTrack';

const NO_BEATS: readonly number[] = [];
const noop = () => {};

/** The beats of the song, in seconds. The same array until they change. */
export function useBeats(tracks: Track[]): readonly number[] {
  const { trackAnalysis } = useAudioService();
  const track = selectBeatTrack(tracks);
  const trackId = track?.trackId;
  const clips = useClips(track);

  const subscribe = useCallback(
    (onChange: () => void) =>
      trackId ? trackAnalysis.subscribe(trackId, onChange) : noop,
    [trackAnalysis, trackId],
  );
  const rhythm = useSyncExternalStore(subscribe, () =>
    trackId ? trackAnalysis.getRhythm(trackId) : undefined,
  );

  return useMemo(
    () => (rhythm ? arrangeTimes(findBeats(rhythm), clips) : NO_BEATS),
    [rhythm, clips],
  );
}
