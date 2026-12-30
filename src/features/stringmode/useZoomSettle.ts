import { type RefObject, useEffect, useRef } from 'react';
import { settleExtent } from '../selection/extent';
import { getPartFinder } from '../selection/partFinder';
import { usePlaybackService } from '../playback/usePlaybackService';
import {
  clampZoom,
  getPixelsPerSecond,
  isZoomedByUser,
  settleZoom,
} from '../timeline/zoomSignals';
import { smoothstep } from './flowLine';
import { findZoomFor, historyAt } from './flowParams';
import { GLIDE_MS } from './useViewGlide';

type ZoomSettleOptions = {
  phantomRef: RefObject<HTMLElement | null>;
  isUserScrubbing: () => boolean;
  glideTo: (time: number) => void;
  isReduced: boolean;
};

/**
 * After a pinch with Edit or Effects open, the view goes on to where all of
 * the selected part is in it, from the left end to the beam (spec 014,
 * decision 2). Nothing else than the user's own zoom may start this.
 */
export function useZoomSettle(options: ZoomSettleOptions) {
  const playback = usePlaybackService();
  const latestRef = useRef(options);
  latestRef.current = options;
  const frameRef = useRef(0);
  const goalRef = useRef<number | null>(null);

  const stop = () => {
    cancelAnimationFrame(frameRef.current);
    goalRef.current = null;
  };
  useEffect(() => stop, []);

  const zoomTo = (goal: number) => {
    const from = getPixelsPerSecond();
    const startedAt = performance.now();
    goalRef.current = goal;
    settleZoom(from);
    const step = () => {
      // The user zooms again, by a button or the wheel.
      if (isZoomedByUser()) return stop();
      const share = smoothstep(0, GLIDE_MS, performance.now() - startedAt);
      if (share === 1) return finish();
      settleZoom(from * (goal / from) ** share);
      frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  };

  const begin = () => {
    const { phantomRef, isUserScrubbing, glideTo, isReduced } =
      latestRef.current;
    const width = phantomRef.current?.clientWidth ?? 0;
    if (width === 0 || isUserScrubbing()) return;
    const view = getPartFinder()?.findView();
    if (!view) return;
    const goal = clampZoom(findZoomFor(view.seconds, width, isReduced));
    settleExtent(historyAt(goal, width, isReduced));
    // What plays moves on by itself.
    if (!playback.isPlaying) glideTo(view.time);
    zoomTo(goal);
    if (isReduced) finish();
  };

  /** Waits until the last movement of the fingers has selected its part. */
  const settle = () => {
    stop();
    frameRef.current = requestAnimationFrame(begin);
  };

  /** A finger that lands finds the view at rest. */
  const finish = () => {
    const goal = goalRef.current;
    stop();
    if (goal !== null) settleZoom(goal);
  };

  return { settle, finish };
}
