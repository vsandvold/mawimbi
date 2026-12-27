import { type Track } from '../tracks/types';

/**
 * The tracks that the user wants to hear. Read from the project and not from
 * the mixer: while one listens to an edit alone, the mixer plays that track
 * only (`TrackService.setAlone`).
 */
export function getAudibleTracks(tracks: Track[]): Track[] {
  const hasSolo = tracks.some(({ solo }) => solo);
  return tracks.filter(({ mute, solo }) => !mute && (!hasSolo || solo));
}
