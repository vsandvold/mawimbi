import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { renderTrackOfflineWindow } from '../tracks/renderTrackOffline';
import { type TrackId } from '../tracks/types';
import {
  PreviewScheduler,
  type PreviewOverlay,
  type PreviewWindowRequest,
} from '../workstation/effectsPreview';
import {
  markPreviewOverlayActive,
  registerPreviewTrigger,
} from './previewOverlayRegistry';

/**
 * How one track sounds while an effect slider is held (spec 006 M6,
 * mawimbi#543). The view reports every frame what it shows, so that a preview
 * covers what is on the screen.
 */
export function usePreviewOverlay(
  trackId: TrackId,
  audioBuffer: AudioBuffer | undefined,
  effectsParamsHash: string | undefined,
) {
  const { analysisWorker } = useAudioService();
  const [previewOverlay, setPreviewOverlay] = useState<
    PreviewOverlay | undefined
  >();
  const schedulerRef = useRef<PreviewScheduler | null>(null);
  const visibleWindowRef = useRef<PreviewWindowRequest | null>(null);
  // True from a drag's first preview request until the drag clears it.
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (!audioBuffer) return;

    const scheduler = new PreviewScheduler({
      renderOfflineWindow: renderTrackOfflineWindow,
      analysePercepts: (buffer) => analysisWorker.analysePercepts(buffer),
      setPreview: (overlay) => {
        setPreviewOverlay(overlay);
        markPreviewOverlayActive(trackId, overlay !== undefined);
      },
    });
    schedulerRef.current = scheduler;

    const unregister = registerPreviewTrigger(trackId, {
      requestPreview: (amounts, echoSync) => {
        isDraggingRef.current = true;
        const request = visibleWindowRef.current;
        if (!request) return;
        // A copy: the view reports into one object, over and over.
        scheduler.schedule(audioBuffer, amounts, { ...request }, echoSync);
      },
      clearPreview: () => {
        isDraggingRef.current = false;
        scheduler.clear();
      },
    });

    return () => {
      unregister();
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, [trackId, audioBuffer, analysisWorker]);

  // A committed result replaces the preview. `useEffectControls` clears it at
  // the end of a drag already; this is for changes from elsewhere, like undo.
  //
  // Not while a drag is in progress: the result then belongs to an earlier
  // commit, and a thumb held still would never ask for its preview again.
  useEffect(() => {
    if (!isDraggingRef.current) schedulerRef.current?.clear();
  }, [effectsParamsHash]);

  const reportVisibleWindow = useCallback((request: PreviewWindowRequest) => {
    visibleWindowRef.current = request;
  }, []);

  return { previewOverlay, reportVisibleWindow };
}
