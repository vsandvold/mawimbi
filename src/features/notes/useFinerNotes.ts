import { useEffect, useState } from 'react';
import { type MelodyData } from '../transcription/MelodyExtractor';
import { useAudioService } from '../audio/useAudioService';
import { saveMelodyData } from '../project/ProjectStorageService';
import { type TrackId } from '../tracks/types';

/**
 * Tracks that were stored before spec 013 lack the stricter notes, and what
 * one sings or plays is found less well without them. So they are analysed
 * again when they are edited. Returns whether that is going on.
 */
export function useFinerNotes(
  trackId: TrackId,
  melody: MelodyData | undefined,
): boolean {
  const { trackAnalysis, analysisWorker, trackService } = useAudioService();
  const isOutdated = melody !== undefined && !melody.strictNotes;
  const [failedTrackId, setFailedTrackId] = useState<TrackId | null>(null);
  const isNeeded = isOutdated && failedTrackId !== trackId;

  useEffect(() => {
    const original = trackService.retrieveAudioBuffer(trackId);
    if (!isNeeded || !original) return;
    let isCancelled = false;
    const analyse = async () => {
      try {
        const found = await analysisWorker.extractMelody(original);
        // Deleted meanwhile, its row would stay for good.
        if (!trackAnalysis.get(trackId)) return;
        trackAnalysis.setMelody(trackId, found);
        await saveMelodyData({ trackId, ...found });
      } catch (error) {
        console.warn('[melody] Could not be found again', error);
        if (!isCancelled) setFailedTrackId(trackId);
      }
    };
    void analyse();
    return () => {
      isCancelled = true;
    };
  }, [trackId, isNeeded, trackAnalysis, analysisWorker, trackService]);

  return isNeeded;
}
