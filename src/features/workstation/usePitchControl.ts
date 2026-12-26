import { SET_TRACK_PITCH } from '../project/projectPageReducer';
import useProjectEdit from '../project/useProjectEdit';
import { type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';

/** Each tap is an edit. The sound follows the project, as it does for undo. */
export function usePitchControl(trackId: TrackId) {
  const trackHook = useTrackService();
  const edit = useProjectEdit();

  return {
    isRendering: trackHook.getPitchState(trackId)?.status === 'rendering',
    setSemitones: (semitones: number) =>
      edit([[SET_TRACK_PITCH, { trackId, semitones }]]),
  };
}
