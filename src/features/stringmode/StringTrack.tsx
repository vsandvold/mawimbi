import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useTrackVolume } from '../../shared/hooks/useTrackVolume';
import { type PreviewWindowRequest } from '../workstation/effectsPreview';
import { usePreviewOverlay } from '../spectrogram/usePreviewOverlay';
import { useSpectrogramCache } from '../spectrogram/useSpectrogramCache';
import { resolveEchoSync } from '../tracks/echoSync';
import { type Track, type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import { type FlowEngine } from './useFlowEngine';
import { faderGain, trackHue } from './trackLook';
import { type NoteLike } from './voices';

/** Labels that `InstrumentClassificationService` gives to unpitched tracks. */
const PERCUSSION_LABELS = ['drums', 'percussion'];
const NO_NOTES: readonly NoteLike[] = [];

type StringTrackProps = {
  track: Track;
  lane: number;
  laneCount: number;
  opacity: number;
  engine: FlowEngine;
};

/**
 * One track of String mode. It has the track analysed, as `Spectrogram` does
 * on the runway, and reports sound and appearance to the engine. The picture
 * itself is one canvas for all tracks.
 */
const StringTrack = ({
  track,
  lane,
  laneCount,
  opacity,
  engine,
}: StringTrackProps) => {
  const { trackId, color, effects, instrument } = track;
  const { scene, lines, windows } = engine;
  const trackHook = useTrackService();
  const audioBuffer = trackHook.retrieveAudioBuffer(trackId);
  const startTime = trackHook.retrieveStartTime(trackId) ?? 0;
  const { volume } = useTrackVolume(trackId);
  const gain = faderGain(
    volume,
    trackHook.retrieveNormalizationGainDb(trackId),
  );

  const entry = useSpectrogramCache(
    trackId,
    audioBuffer,
    color,
    effects,
    resolveEchoSync(track.echoSync, track.tempo),
  );
  const { previewOverlay, reportVisibleWindow } = usePreviewOverlay(
    trackId,
    audioBuffer,
    color,
    entry,
  );

  useLayoutEffect(() => {
    const hue = trackHue(color);
    scene.setTrack(trackId, { hue, startTime, gain, opacity, lane, laneCount });
  }, [scene, trackId, color, startTime, gain, opacity, lane, laneCount]);

  const features = entry?.percepts;
  const notes = entry?.melody?.notes ?? NO_NOTES;
  const percussive = instrument
    ? PERCUSSION_LABELS.includes(instrument)
    : undefined;
  const preview = useMemo(
    () =>
      previewOverlay?.percepts && {
        features: previewOverlay.percepts,
        startSeconds: previewOverlay.startSeconds,
      },
    [previewOverlay],
  );
  useEffect(() => {
    if (!features) return;
    lines.setSound(trackId, { features, notes, percussive, preview });
  }, [lines, trackId, features, notes, percussive, preview]);

  useEffect(() => {
    windows.set(trackId, createWindowReporter(startTime, reportVisibleWindow));
    return () => {
      windows.delete(trackId);
    };
  }, [windows, trackId, startTime, reportVisibleWindow]);

  useLayoutEffect(
    () => () => {
      scene.removeTrack(trackId);
      lines.removeSound(trackId);
    },
    [scene, lines, trackId],
  );

  return <div hidden className="string-mode__track" data-track-id={trackId} />;
};

/** Reports in the track's own time. Runs per frame, so it reuses its object. */
function createWindowReporter(
  startTime: number,
  report: (request: PreviewWindowRequest) => void,
): FlowEngine['windows'] extends Map<TrackId, infer Reporter>
  ? Reporter
  : never {
  const request = { startSeconds: 0, endSeconds: 0 };
  return (start, end) => {
    request.startSeconds = start - startTime;
    request.endSeconds = end - startTime;
    report(request);
  };
}

export default StringTrack;
