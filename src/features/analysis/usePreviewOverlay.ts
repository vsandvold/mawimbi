import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { type EchoSync } from '../tracks/echoSync';
import { type EffectAmounts, hashEffectAmounts } from '../tracks/EffectsChain';
import { renderTrackOfflineWindow } from '../tracks/renderTrackOffline';
import { type TrackId } from '../tracks/types';
import {
  PreviewScheduler,
  type PreviewOverlay,
  type PreviewWindowRequest,
} from './effectsPreview';
import {
  markPreviewOverlayActive,
  registerPreviewTrigger,
} from './previewOverlayRegistry';
import { type TrackAnalysis } from './TrackAnalysisCache';

/** What the track sounds like now, as opposed to what was analysed last. */
export type CommittedSound = {
  effects: EffectAmounts;
  echoSync: EchoSync | null;
  pitchSemitones: number | undefined;
  isVoice: boolean | undefined;
};

/**
 * How the part of a track that is on the screen sounds, for as long as the
 * analysis of the whole track lags behind: while an effect slider is held
 * (spec 006 M6, mawimbi#543), and after an effect is committed, when the whole
 * track can take many seconds. The view reports every frame what it shows.
 */
export function usePreviewOverlay(
  trackId: TrackId,
  audioBuffer: AudioBuffer | undefined,
  analysis: TrackAnalysis | undefined,
  { effects, echoSync, pitchSemitones, isVoice }: CommittedSound,
) {
  const { analysisWorker } = useAudioService();
  const [previewOverlay, setPreviewOverlay] = useState<
    PreviewOverlay | undefined
  >();
  const schedulerRef = useRef<PreviewScheduler | null>(null);
  const visibleWindowRef = useRef<PreviewWindowRequest | null>(null);
  // True from a drag's first preview request until the drag clears it.
  const isDraggingRef = useRef(false);
  const [dragCount, setDragCount] = useState(0);

  useEffect(() => {
    if (!audioBuffer) return;

    const scheduler = new PreviewScheduler({
      renderOfflineWindow: renderTrackOfflineWindow,
      analysePercepts: (buffer) => analysisWorker.analyseWindow(buffer),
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
        // The commit comes along with this, so the preview must not go yet.
        setDragCount((count) => count + 1);
      },
    });

    return () => {
      unregister();
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, [trackId, audioBuffer, analysisWorker]);

  const analysedHash = analysis?.effectsParamsHash;
  const committedHash = hashEffectAmounts(
    effects,
    echoSync,
    pitchSemitones,
    isVoice,
  );
  // The notes in the picture are shifted with the analysis of the whole track.
  const isSamePitch = analysis?.pitchSemitones === pitchSemitones;

  // Not while a drag is in progress: its own previews are newer than what was
  // committed, and a thumb held still would never ask for another one.
  useEffect(() => {
    const scheduler = schedulerRef.current;
    if (isDraggingRef.current || !scheduler || !audioBuffer) return;
    const request = visibleWindowRef.current;
    if (analysedHash === committedHash || !isSamePitch || !request) {
      scheduler.clear();
      return;
    }
    scheduler.schedule(audioBuffer, effects, { ...request }, echoSync);
    // `committedHash` stands for `effects` and `echoSync`, whose identities
    // change without their values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioBuffer, analysedHash, committedHash, isSamePitch, dragCount]);

  const reportVisibleWindow = useCallback((request: PreviewWindowRequest) => {
    visibleWindowRef.current = request;
  }, []);

  return { previewOverlay, reportVisibleWindow };
}
