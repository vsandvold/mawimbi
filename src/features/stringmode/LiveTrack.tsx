import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { type MagnitudeSource } from '../spectrogram/magnitudeSource';
import { timelineRenderLoop } from '../spectrogram/TimelineRenderLoop';
import { type TrackColor } from '../tracks/types';
import { AXIS_HIGH_MIDI, AXIS_LOW_MIDI } from './flowLine';
import { type SceneTrack } from './FlowScene';
import { LiveTake } from './LiveTake';
import { trackHue } from './trackLook';
import { type FlowEngine } from './useFlowEngine';

const LIVE_TRACK_ID = '__recording__';
const RIBBON = 1;

type LiveTrackProps = {
  color: TrackColor;
  lane: number;
  laneCount: number;
  opacity: number;
  engine: FlowEngine;
};

/**
 * The take that is being recorded, as a ribbon of its own (spec 010, M7).
 * Afterwards it is a track like any other, analysed as a whole.
 */
const LiveTrack = ({
  color,
  lane,
  laneCount,
  opacity,
  engine,
}: LiveTrackProps) => {
  const { scene, lines } = engine;
  const playback = usePlaybackService();
  const recording = useRecordingService();

  // A recording has no normalization yet, so it is drawn as it is played.
  const look = { hue: trackHue(color), gain: 1, opacity, lane, laneCount };
  const lookRef = useRef<Omit<SceneTrack, 'startTime'>>(look);
  lookRef.current = look;

  useEffect(() => {
    let source: MagnitudeSource | null = null;
    let take: LiveTake | null = null;
    let isConnecting = false;
    let isUnmounted = false;

    // The microphone may still be opening when this mounts.
    const connect = async () => {
      isConnecting = true;
      const created = await recording.createMagnitudeSource();
      isConnecting = false;
      if (isUnmounted) {
        created?.dispose();
      } else if (created) {
        source = created;
        take = new LiveTake(created.sampleRate);
      }
    };

    const update = () => {
      if (!source || !take) {
        if (!isConnecting) void connect();
        return;
      }
      const frames = source.take();
      // What was played during the count-in does not belong to the take.
      if (frames.length === 0 || !recording.isOverdubRecording()) return;
      take.projectPeak = lines.projectPeak;
      take.push(frames, {
        engineTime: playback.getEngineTime(),
        drawnTime: playback.getHeardTime(),
      });
      scene.setTrack(LIVE_TRACK_ID, {
        ...lookRef.current,
        startTime: take.startTime,
      });
      scene.setLines(LIVE_TRACK_ID, {
        parts: [{ line: take.line, kind: RIBBON, share: 1 }],
        laneLow: AXIS_LOW_MIDI,
        laneHigh: AXIS_HIGH_MIDI,
      });
    };
    // In the first phase of the frame, so that the stage draws the news.
    const unregister = timelineRenderLoop.register({
      bypassIdle: true,
      ignoresWindow: true,
      peekDirty: () => true,
      measure: update,
      write: () => {},
    });
    return () => {
      isUnmounted = true;
      unregister();
      source?.dispose();
      // Last, or one more frame would bring the line back for good.
      scene.removeTrack(LIVE_TRACK_ID);
    };
    // Hook objects reference stable service singletons via getters
  }, [scene, lines]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    scene.setTrack(LIVE_TRACK_ID, {
      ...lookRef.current,
      startTime: playback.transportTime,
    });
    // Hook objects reference stable service singletons via getters
  }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
};

export default LiveTrack;
