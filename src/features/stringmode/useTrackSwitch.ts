import { type RefObject, useEffect, useRef, useState } from 'react';
import { useRecordingService } from '../recording/useRecordingService';
import { type Track } from '../tracks/types';
import { type FocusSheet } from '../timeline/timelineTrackTier';
import { useTimelineGesture } from '../timeline/useTimelineGesture';
import {
  getNeighbourTrack,
  getTrackInFocus,
  stepTrackInFocus,
  type TrackStep,
} from '../selection/trackInFocus';
import { STRING_MODE } from './flowParams';
import { TrackLight } from './TrackLight';
import { type FlowEngine } from './useFlowEngine';

/**
 * Changes the track in focus, by a swipe while a drawer is open or by a step,
 * and lets the light go along. Sets no React state while the finger moves.
 */
export function useTrackSwitch(
  tracks: Track[],
  engine: FlowEngine,
  stageRef: RefObject<HTMLElement | null>,
  sheet: FocusSheet,
  isReduced: boolean,
) {
  const recording = useRecordingService();
  const isReducedRef = useRef(isReduced);
  isReducedRef.current = isReduced;
  const [light] = useState(
    () => new TrackLight(engine.scene, () => isReducedRef.current),
  );
  const trackIds = tracks.map(({ trackId }) => trackId);

  useEffect(() => {
    const update = () => light.update();
    engine.updates.add(update);
    return () => {
      engine.updates.delete(update);
    };
  }, [engine, light]);

  const showFocus = () => {
    const trackId = getTrackInFocus();
    if (trackId !== null) light.settleOn(trackId);
  };

  const stepTrack = (step: TrackStep) => {
    stepTrackInFocus(trackIds, step);
    showFocus();
  };

  const gesture = useTimelineGesture({
    stageRef,
    beam: STRING_MODE.now,
    sheet,
    isLocked: () => recording.isTransportLocked,
    onFollowTrack: (progress) => {
      const current = getTrackInFocus();
      if (current === null) return;
      const step = progress > 0 ? 'next' : 'previous';
      const neighbour = getNeighbourTrack(trackIds, step);
      light.follow(current, neighbour, Math.abs(progress));
    },
    onReleaseTrack: (step) => (step ? stepTrack(step) : showFocus()),
  });

  return { ...gesture, stepTrack };
}
