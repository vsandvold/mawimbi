import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { arrangeTimes } from '../arrange/arrangeTimes';
import { useAudioService } from '../audio/useAudioService';
import { getSongBeats } from '../arrange/songBeats';
import { getClipEnd, getClips } from '../tracks/clips';
import { type Track } from '../tracks/types';
import { useClips } from '../tracks/useClips';
import { findBeats } from './findBeats';
import { selectBeatTrack } from './selectBeatTrack';

const NO_BEATS: readonly number[] = [];
const noop = () => {};

type SongBeats = {
  /** Those that are heard. */
  beats: readonly number[];
  /** With those that go on in silence, over the whole song. */
  grid: readonly number[];
};

/** In seconds of the song. The same arrays until they change. */
export function useBeats(tracks: Track[]): SongBeats {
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

  const recorded = useMemo(
    () => (rhythm ? findBeats(rhythm) : NO_BEATS),
    [rhythm],
  );
  const beats = useMemo(() => arrangeTimes(recorded, clips), [recorded, clips]);
  const homeShift = track?.startTime ?? 0;
  const end = getSongEnd(tracks);
  const grid = useMemo(
    () => getSongBeats(recorded, clips, homeShift, end),
    [recorded, clips, homeShift, end],
  );
  return { beats, grid };
}

/** Without tracks whose length is not known yet. */
function getSongEnd(tracks: Track[]): number {
  const ends = tracks.flatMap(getClips).map(getClipEnd).filter(Number.isFinite);
  return Math.max(0, ...ends);
}
