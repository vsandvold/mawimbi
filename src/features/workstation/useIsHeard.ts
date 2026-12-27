import { getClips, isRendered } from '../tracks/clips';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';

/** Whether what was asked for last is what plays. */
export function useIsHeard(tracks: readonly Track[]): boolean {
  const { getPitchState, getPiecesState } = useTrackService();
  return tracks
    .map((track) => {
      const { trackId, pitchSemitones: semitones = ORIGINAL_PITCH } = track;
      const pitch = getPitchState(trackId);
      const pieces = getPiecesState(trackId);
      const hasPitch =
        !pitch ||
        pitch.status === 'failed' ||
        pitch.sound?.semitones === semitones;
      const hasClips =
        pieces?.clips === track.clips || !getClips(track).some(isRendered);
      return hasPitch && hasClips && pieces?.status !== 'rendering';
    })
    .every(Boolean);
}
