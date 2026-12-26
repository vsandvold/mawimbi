import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useTrackVolume } from '../../shared/hooks/useTrackVolume';
import { usePreviewOverlay } from '../analysis/usePreviewOverlay';
import { useTrackAnalysis } from '../analysis/useTrackAnalysis';
import { isPercussionLabel } from '../classification/instrumentLabels';
import { type PreviewWindowRequest } from '../workstation/effectsPreview';
import { resolveEchoSync } from '../tracks/echoSync';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track, type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import { type FlowEngine } from './useFlowEngine';
import { faderGain, trackHue } from './trackLook';
import { transposeNotes, type NoteLike } from './voices';

const NO_NOTES: readonly NoteLike[] = [];

type StringTrackProps = {
  track: Track;
  lane: number;
  laneCount: number;
  opacity: number;
  engine: FlowEngine;
};

/**
 * One track of String mode. It has the track analysed, and reports sound and
 * appearance to the engine. The picture itself is one canvas for all tracks.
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
  const sound = trackHook.getPitchState(trackId)?.sound;
  const { volume } = useTrackVolume(trackId);
  const gain = faderGain(
    volume,
    trackHook.retrieveNormalizationGainDb(trackId),
  );

  const analysis = useTrackAnalysis(
    trackId,
    audioBuffer,
    sound,
    effects,
    resolveEchoSync(track.echoSync, track.tempo),
  );
  const { previewOverlay: preview, reportVisibleWindow } = usePreviewOverlay(
    trackId,
    sound?.audioBuffer,
    analysis?.effectsParamsHash,
  );

  useLayoutEffect(() => {
    const hue = trackHue(color);
    scene.setTrack(trackId, { hue, startTime, gain, opacity, lane, laneCount });
  }, [scene, trackId, color, startTime, gain, opacity, lane, laneCount]);

  const features = analysis?.percepts;
  const originalNotes = analysis?.melody?.notes ?? NO_NOTES;
  const semitones = analysis?.pitchSemitones ?? ORIGINAL_PITCH;
  const notes = useMemo(
    () => transposeNotes(originalNotes, semitones),
    [originalNotes, semitones],
  );
  const percussive = instrument ? isPercussionLabel(instrument) : undefined;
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
