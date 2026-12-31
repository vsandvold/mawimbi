import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useTrackVolume } from '../tracks/useTrackVolume';
import { usePreviewOverlay } from '../analysis/usePreviewOverlay';
import { useTrackAnalysis } from '../analysis/useTrackAnalysis';
import { findMostHeard } from '../arrange/arrangeTimes';
import { isPercussionLabel } from '../classification/instrumentLabels';
import { type PreviewWindowRequest } from '../analysis/effectsPreview';
import { type Clip } from '../tracks/clips';
import { type CurvePoint } from '../tracks/curves';
import { getTrackCurvePoints } from '../arrange/curves';
import { resolveEchoSync } from '../tracks/echoSync';
import { DEFAULT_EFFECT_AMOUNTS } from '../tracks/EffectsChain';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track, type TrackId } from '../tracks/types';
import { useClips } from '../tracks/useClips';
import {
  useClipsPreview,
  useCurvesPreview,
} from '../selection/useClipsPreview';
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
  /** The fades of the whole mix. */
  mixCurve: readonly CurvePoint[];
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
  mixCurve,
  engine,
}: StringTrackProps) => {
  const { trackId, color, effects, instrument } = track;
  const { scene, lines, windows } = engine;
  const trackHook = useTrackService();
  const audioBuffer = trackHook.retrieveAudioBuffer(trackId);
  const playedClips = useClips(track);
  const clips = useClipsPreview(trackId) ?? playedClips;
  const sound = trackHook.getPitchState(trackId)?.sound;
  const { volume } = useTrackVolume(trackId);
  const gain = faderGain(
    volume,
    trackHook.retrieveNormalizationGainDb(trackId),
  );

  const echoSync = resolveEchoSync(track.echoSync, track.tempo);
  const analysis = useTrackAnalysis(
    trackId,
    audioBuffer,
    sound,
    effects,
    echoSync,
  );
  const { previewOverlay: preview, reportVisibleWindow } = usePreviewOverlay(
    trackId,
    sound?.audioBuffer,
    analysis,
    {
      effects: effects ?? DEFAULT_EFFECT_AMOUNTS,
      echoSync,
      pitchSemitones: sound?.semitones,
      isVoice: sound?.isVoice,
    },
  );

  useLayoutEffect(() => {
    const hue = trackHue(color);
    scene.setTrack(trackId, { hue, gain, opacity, lane, laneCount });
  }, [scene, trackId, color, gain, opacity, lane, laneCount]);

  const features = analysis?.percepts;
  const originalNotes = analysis?.melody?.notes ?? NO_NOTES;
  const semitones = analysis?.pitchSemitones ?? ORIGINAL_PITCH;
  const notes = useMemo(
    () => transposeNotes(originalNotes, semitones),
    [originalNotes, semitones],
  );
  const { startTime, duration, clips: ownClips } = track;
  const curvesPreview = useCurvesPreview(trackId);
  const ownCurves =
    curvesPreview === undefined ? track.curves : (curvesPreview ?? undefined);
  const curves = useMemo(() => {
    const own = getTrackCurvePoints({
      startTime,
      duration,
      clips: ownClips,
      curves: ownCurves,
    });
    return [own.volume, own.partVolume, mixCurve];
  }, [startTime, duration, ownClips, ownCurves, mixCurve]);
  const percussive = instrument ? isPercussionLabel(instrument) : undefined;
  useEffect(() => {
    if (!features) return;
    lines.setSound(trackId, {
      features,
      notes,
      clips,
      curves,
      percussive,
      preview,
    });
  }, [lines, trackId, features, notes, clips, curves, percussive, preview]);

  useEffect(() => {
    windows.set(trackId, createWindowReporter(clips, reportVisibleWindow));
    return () => {
      windows.delete(trackId);
    };
  }, [windows, trackId, clips, reportVisibleWindow]);

  useLayoutEffect(
    () => () => {
      scene.removeTrack(trackId);
      lines.removeSound(trackId);
    },
    [scene, lines, trackId],
  );

  return <div hidden className="string-mode__track" data-track-id={trackId} />;
};

/**
 * Reports which part of the recording is on the screen. Runs per frame, so it
 * reuses its object.
 */
function createWindowReporter(
  clips: readonly Clip[],
  report: (request: PreviewWindowRequest) => void,
): FlowEngine['windows'] extends Map<TrackId, infer Reporter>
  ? Reporter
  : never {
  const request = { startSeconds: 0, endSeconds: 0 };
  return (start, end) => {
    // Of several pieces, only the one that is seen most can be previewed.
    const clip = findMostHeard(clips, start, end);
    request.startSeconds = clip ? toRecordingTime(clip, start) : 0;
    request.endSeconds = clip ? toRecordingTime(clip, end) : 0;
    report(request);
  };
}

function toRecordingTime(
  { start, offset, stretch = 1 }: Clip,
  songTime: number,
): number {
  return offset + (songTime - start) / stretch;
}

export default StringTrack;
