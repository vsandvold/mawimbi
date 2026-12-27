import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { type TrackAnalysis } from '../analysis/TrackAnalysisCache';
import { useAudioService } from '../audio/useAudioService';
import { type Track } from '../tracks/types';
import { getEvents, getEventUnit } from './getEvents';

/**
 * The events of a track and what one is called, `null` while they are being
 * looked for. The same objects until something about them changes.
 */
export function useNoteEvents(track: Track) {
  const analysis = useAnalysis(track.trackId);
  const { melody, rhythm } = analysis ?? {};
  const { boundaries, unit, instrument } = track;
  return useMemo(
    () => ({
      events: getEvents(track, analysis),
      unit: getEventUnit(track, analysis),
      analysis,
    }),
    // Of the track and its analysis, only this matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [melody, rhythm, boundaries, unit, instrument, track.trackId],
  );
}

function useAnalysis(trackId: string): TrackAnalysis | undefined {
  const { trackAnalysis } = useAudioService();
  const subscribe = useCallback(
    (onChange: () => void) => trackAnalysis.subscribe(trackId, onChange),
    [trackAnalysis, trackId],
  );
  return useSyncExternalStore(subscribe, () => trackAnalysis.get(trackId));
}
