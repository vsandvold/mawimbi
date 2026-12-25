// Bridge hook (spec 006 M6, mawimbi#543): owns this track's PreviewScheduler
// and exposes the current provisional overlay to `Spectrogram.tsx`'s render
// loop, plus a `reportVisibleWindow` callback the same component's write
// phase calls every frame so a drag tick always previews the window
// actually on screen (not a stale one).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { renderTrackOfflineWindow } from '../tracks/renderTrackOffline';
import { type TrackColor, type TrackId } from '../tracks/types';
import {
  PreviewScheduler,
  type PreviewOverlay,
  type PreviewWindowRequest,
} from '../workstation/effectsPreview';
import {
  markPreviewOverlayActive,
  registerPreviewTrigger,
} from './previewOverlayRegistry';
import { type TrackSpectrogramEntry } from './SpectrogramCache';

export function usePreviewOverlay(
  trackId: TrackId,
  audioBuffer: AudioBuffer | undefined,
  color: TrackColor,
  entry: TrackSpectrogramEntry | undefined,
) {
  const audioService = useAudioService();
  const [previewOverlay, setPreviewOverlay] = useState<
    PreviewOverlay | undefined
  >();
  const schedulerRef = useRef<PreviewScheduler | null>(null);
  const visibleWindowRef = useRef<PreviewWindowRequest | null>(null);
  // Mirrors `previewOverlay` state outside React so the overlay's
  // `ImageBitmap` can be closed the instant it's replaced or cleared,
  // including from the unmount cleanup below — a `useState` closure
  // captured at effect-setup time would otherwise see a stale value
  // (code review finding, mawimbi#551: without this, every replaced or
  // cleared overlay tile leaked, since nothing ever called `.close()` on
  // it — unlike `SpectrogramCache.setEntry`'s explicit stale-tile close).
  const currentOverlayRef = useRef<PreviewOverlay | undefined>(undefined);
  // True from a drag's first preview request until the drag clears it.
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (!audioBuffer) return;

    const scheduler = new PreviewScheduler({
      renderOfflineWindow: renderTrackOfflineWindow,
      analyseToResult: (buffer, col) =>
        audioService.spectrogramCache.analyseToResult(buffer, col),
      setPreview: (id, overlay) => {
        currentOverlayRef.current?.tile.close();
        currentOverlayRef.current = overlay;
        setPreviewOverlay(overlay);
        markPreviewOverlayActive(id, true);
      },
      clearPreview: (id) => {
        currentOverlayRef.current?.tile.close();
        currentOverlayRef.current = undefined;
        setPreviewOverlay(undefined);
        markPreviewOverlayActive(id, false);
      },
    });
    schedulerRef.current = scheduler;

    const unregister = registerPreviewTrigger(trackId, {
      requestPreview: (amounts, echoSync) => {
        isDraggingRef.current = true;
        const request = visibleWindowRef.current;
        if (!request) return;
        scheduler.schedule(
          trackId,
          audioBuffer,
          color,
          amounts,
          request,
          echoSync,
        );
      },
      clearPreview: () => {
        isDraggingRef.current = false;
        scheduler.clear(trackId);
      },
    });

    return () => {
      unregister();
      scheduler.dispose();
      schedulerRef.current = null;
      currentOverlayRef.current?.tile.close();
      currentOverlayRef.current = undefined;
    };
    // color is a stable per-track identity object; audioService is a
    // stable singleton accessed via context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, audioBuffer]);

  // The commit refresh landing (its result stamps a new effectsParamsHash
  // on `entry`) supersedes any provisional preview for this track — clear
  // it so the committed tiles show through immediately instead of waiting
  // for the next drag tick. This is a secondary safety net (e.g. an
  // external change to `effects`, such as undo, that never goes through
  // `commitAmount` at all) — the primary clear path is the direct
  // `clearTrackPreview` call `commitAmount`/the unmount safety net make in
  // `useEffectControls.ts`, since a commit that lands back at the same
  // amount it started from never changes this hash (code review finding,
  // mawimbi#551).
  //
  // A drag still in progress is exempt: the refresh landing then belongs to
  // an earlier commit, so the preview is the newer of the two, and a thumb
  // held still would never request it again.
  useEffect(() => {
    if (isDraggingRef.current) return;
    schedulerRef.current?.clear(trackId);
    // trackId is stable for the lifetime of this hook instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.effectsParamsHash]);

  const reportVisibleWindow = useCallback(
    (request: PreviewWindowRequest | null) => {
      visibleWindowRef.current = request;
    },
    [],
  );

  return { previewOverlay, reportVisibleWindow };
}
