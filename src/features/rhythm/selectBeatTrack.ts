import { isPercussionLabel } from '../classification/instrumentLabels';
import { type Track } from '../tracks/types';
import { isConfidentTempo } from './tempo';

/**
 * The track whose beat is the beat of the whole project, or null if there is
 * no audible track with a tempo to trust. One pulse is heard in everything
 * that sounds together, so there is never more than one.
 *
 * A band follows its drums, and so does this. A bass or a melody alone often
 * has as many notes off the beat as on it. The tracker can then lock on to the
 * off-beats, and be more confident about it than it is about the drums.
 */
export function selectBeatTrack(tracks: Track[]): Track | null {
  // Equal to what is audible: mute and solo are always written to both.
  const hasSolo = tracks.some(({ solo }) => solo);
  const candidates = tracks.filter(
    ({ mute, solo, tempo }) =>
      !mute && (solo || !hasSolo) && isConfidentTempo(tempo),
  );
  const drums = candidates.filter(({ instrument }) =>
    isPercussionLabel(instrument),
  );
  return (drums.length > 0 ? drums : candidates).reduce<Track | null>(
    (best, track) =>
      best && best.tempo!.confidence >= track.tempo!.confidence ? best : track,
    null,
  );
}
