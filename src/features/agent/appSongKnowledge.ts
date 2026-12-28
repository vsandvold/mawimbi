import AudioService from '../audio/AudioService';
import { getKeptSelection } from '../selection/keptSelection';
import { getTrackInFocus } from '../selection/trackInFocus';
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
