import { type RefObject, useEffect, useRef, useState } from 'react';
import { useRecordingService } from '../recording/useRecordingService';
import { type FocusSheet } from '../timeline/timelineTrackTier';
import {
  type HoldHandlers,
  useTimelineGesture,
} from '../timeline/useTimelineGesture';
import {
  type FocusStop,
  getNeighbourStop,
  getStopInFocus,
  stepFocus,
  type TrackStep,
} from '../selection/trackInFocus';
import { STRING_MODE } from './flowParams';
import { TrackLight } from './TrackLight';
import { followFinger, letGoOfTint } from './swipeTint';
import { type FlowEngine } from './useFlowEngine';

/**
 * Changes the track in focus, or goes to the whole mix, by a swipe while a
 * drawer is open or by a step, and lets the light go along, and the background
 * scroll. Sets no React state while the finger moves.
 */
export function useTrackSwitch(
  stops: readonly FocusStop[],
  engine: FlowEngine,
  stageRef: RefObject<HTMLElement | null>,
  /** The strip that `TrackTint` shows a part of. */
  tintRef: RefObject<HTMLElement | null>,
  sheet: FocusSheet,
  isReduced: boolean,
  hold: HoldHandlers,
) {
  const recording = useRecordingService();
  const isReducedRef = useRef(isReduced);
  isReducedRef.current = isReduced;
  const [light] = useState(
    () => new TrackLight(engine.scene, () => isReducedRef.current),
  );
  useEffect(() => {
    const update = () => light.update();
    engine.updates.add(update);
    return () => {
      engine.updates.delete(update);
    };
  }, [engine, light]);

  const showFocus = () => {
    const stop = getStopInFocus(stops);
    if (stop !== null) light.settleOn(stop);
  };

  const stepTrack = (step: TrackStep) => {
    stepFocus(stops, step);
    showFocus();
  };

  const gesture = useTimelineGesture({
    stageRef,
    beam: STRING_MODE.now,
    sheet,
    isLocked: () => recording.isTransportLocked,
    onFollowTrack: (progress, upPx) => {
      const current = getStopInFocus(stops);
      if (current === null) return;
      const step = progress > 0 ? 'next' : 'previous';
      const neighbour = getNeighbourStop(stops, step);
      light.follow(current, neighbour, Math.abs(progress));
      // At the ends there is nothing that could come in.
      followFinger(tintRef.current, neighbour === null ? 0 : upPx);
    },
    onReleaseTrack: (step) => {
      letGoOfTint(tintRef.current);
      if (step) stepTrack(step);
      else showFocus();
    },
    hold,
  });

  return { ...gesture, stepTrack };
}
