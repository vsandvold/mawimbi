import { type Track } from '../tracks/types';

/**
 * The tracks that the user wants to hear. Read from the project and not from
 * the mixer: while the effects drawer is open, the mixer plays muted tracks as
 * well (`TrackService.setEditFocus`).
 */
export function getAudibleTracks(tracks: Track[]): Track[] {
  const hasSolo = tracks.some(({ solo }) => solo);
  return tracks.filter(({ mute, solo }) => !mute && (!hasSolo || solo));
}
