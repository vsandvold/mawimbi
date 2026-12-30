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
import { type Backdrop } from './flowRenderer';
import { type Rgb } from './stagePalette';
import { TrackLight } from './TrackLight';
import { TrackTint } from './TrackTint';
import { type FlowEngine } from './useFlowEngine';

const BEAM = `${100 * STRING_MODE.now}%`;

/**
 * Changes the track in focus, or goes to the whole mix, by a swipe while a
 * drawer is open or by a step, and lets the light and the tint of the background
 * go along. Sets no React state while the finger moves.
 */
export function useTrackSwitch(
  stops: readonly FocusStop[],
  engine: FlowEngine,
  stageRef: RefObject<HTMLElement | null>,
  /** Shows below the canvas, between it and the drawer. */
  rootRef: RefObject<HTMLElement | null>,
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
  const [tint] = useState(
    () => new TrackTint(engine.scene, () => isReducedRef.current),
  );
  const isShown = sheet !== null && !recording.isTransportLocked;
  const getTintedStop = () => (isShown ? getStopInFocus(stops) : null);
  const getTintedStopRef = useRef(getTintedStop);
  getTintedStopRef.current = getTintedStop;

  useEffect(() => {
    let shown: Backdrop | null = null;
    const update = () => {
      light.update();
      tint.update(getTintedStopRef.current());
      const { backdrop } = engine.scene;
      if (backdrop === shown) return;
      shown = backdrop;
      if (rootRef.current) showBehind(rootRef.current, backdrop);
    };
    engine.updates.add(update);
    return () => {
      engine.updates.delete(update);
    };
  }, [engine, light, tint, rootRef]);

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
    onFollowTrack: (progress) => {
      const current = getStopInFocus(stops);
      if (current === null) return;
      const step = progress > 0 ? 'next' : 'previous';
      const neighbour = getNeighbourStop(stops, step);
      light.follow(current, neighbour, Math.abs(progress));
      tint.follow(current, neighbour, Math.abs(progress));
    },
    onReleaseTrack: (step) => {
      tint.letGo();
      if (step) stepTrack(step);
      else showFocus();
    },
    hold,
  });

  return { ...gesture, stepTrack };
}

/** The same background as on the canvas. */
function showBehind(root: HTMLElement, backdrop: Backdrop | null): void {
  root.style.background = backdrop
    ? `linear-gradient(to right, ${toCss(backdrop.left)} ${BEAM}, ${toCss(backdrop.right)} ${BEAM})`
    : '';
}

function toCss(rgb: Rgb): string {
  return `rgb(${rgb.map((part) => Math.round(255 * part)).join(' ')})`;
}
