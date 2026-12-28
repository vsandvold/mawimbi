import AudioService from '../../audio/AudioService';
import { resetFocusSignals } from '../focusSignals';
import { setTrackInFocus } from '../../selection/trackInFocus';
import { resetZoom } from '../../timeline/zoomSignals';

export function resetAllSignals(): void {
  const audioService = AudioService.getInstance();
  audioService.playbackService.reset();
  audioService.recordingService.reset();
  audioService.trackService.reset();
  audioService.classificationService.reset();
  resetFocusSignals();
  setTrackInFocus(null);
  resetZoom();
}
