import AudioService from '../audio/AudioService';
import { getKeptSelection } from '../workstation/keptSelection';
import { getTrackInFocus } from '../workstation/trackInFocus';
import { type SongKnowledge } from './SongKnowledge';

export function createAppSongKnowledge({
  playbackService,
  trackAnalysis,
}: Pick<AudioService, 'playbackService' | 'trackAnalysis'>): SongKnowledge {
  return {
    getAnalysis: (trackId) => trackAnalysis.get(trackId),
    getPlayhead: () => playbackService.getEngineTime(),
    getSelection: getKeptSelection,
    getTrackInFocus,
  };
}
