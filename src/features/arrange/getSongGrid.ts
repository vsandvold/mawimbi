import { getSongBeats } from './songBeats';
import { getClipEnd, getClips } from '../tracks/clips';
import { type Track, type TrackId } from '../tracks/types';
import { findBeats } from '../rhythm/findBeats';
import { type RhythmData } from '../rhythm/RhythmAnalyser';
import { selectBeatTrack } from '../rhythm/selectBeatTrack';

/** What `useBeats` gives as `grid`, for those outside of React. */
export function getSongGrid(
  tracks: Track[],
  getRhythm: (trackId: TrackId) => RhythmData | undefined,
): number[] {
  const track = selectBeatTrack(tracks);
  const rhythm = track && getRhythm(track.trackId);
  if (!rhythm) return [];
  return getSongBeats(
    findBeats(rhythm),
    getClips(track),
    track.startTime,
    getSongEnd(tracks),
  );
}

/** Without tracks whose length is not known yet. */
export function getSongEnd(tracks: Track[]): number {
  const ends = tracks.flatMap(getClips).map(getClipEnd).filter(Number.isFinite);
  return Math.max(0, ...ends);
}
