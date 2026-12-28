import { getSongBeats } from '../arrange/songBeats';
import { getClipEnd, getClips } from '../tracks/clips';
import { type Track, type TrackId } from '../tracks/types';
import { findBeats } from './findBeats';
import { type RhythmData } from './RhythmAnalyser';
import { selectBeatTrack } from './selectBeatTrack';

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
