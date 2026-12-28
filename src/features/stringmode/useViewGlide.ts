import { type RefObject, useEffect, useRef } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { followZoom, getPixelsPerSecond } from '../timeline/zoomSignals';
import { smoothstep } from './flowLine';
import { zoomToSee } from './flowParams';

/** Long enough to follow, short enough not to wait for. */
const GLIDE_MS = 200;
/** Finite, because `smoothstep` takes an infinite time for none at all. */
const LONG_AGO = -GLIDE_MS;

type ViewGlideOptions = {
  phantomRef: RefObject<HTMLElement | null>;
  /** What the picture shows without a glide. */
  getTime: () => number;
  syncScrollToTime: (time: number) => void;
  isReduced: boolean;
};

/**
 * Takes the view to another time, and zoom, after a tap that asked for it. It
 * glides there, because a sudden jump is confusing (spec 014, decision 9). The
 * sound and the selection are there at once. Only the picture follows.
 */
export function useViewGlide(options: ViewGlideOptions) {
  const playback = usePlaybackService();
  const latestRef = useRef(options);
  latestRef.current = options;
  const glideRef = useRef({ from: 0, startedAt: LONG_AGO });
  const frameRef = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  const getShare = () => {
    const passed = performance.now() - glideRef.current.startedAt;
    return smoothstep(0, GLIDE_MS, passed);
  };

  const getShownTime = () => {
    const goal = latestRef.current.getTime();
    const share = getShare();
    if (share === 1) return goal;
    const { from } = glideRef.current;
    return from + (goal - from) * share;
  };

  const glideZoom = (goal: number) => {
    const from = getPixelsPerSecond();
    let last = from;
    const step = () => {
      // A pinch goes first.
      if (getPixelsPerSecond() !== last) return;
      const share = getShare();
      followZoom(from * (goal / from) ** share);
      last = getPixelsPerSecond();
      if (share < 1) frameRef.current = requestAnimationFrame(step);
    };
    step();
  };

  /** With `history`, that many seconds are seen of what was heard before. */
  const glideTo = (time: number, history?: number) => {
    const { phantomRef, syncScrollToTime, isReduced } = latestRef.current;
    const from = getShownTime();
    playback.seekTo(time);
    syncScrollToTime(time);
    cancelAnimationFrame(frameRef.current);
    const startedAt = isReduced ? LONG_AGO : performance.now();
    glideRef.current = { from, startedAt };
    const width = phantomRef.current?.clientWidth ?? 0;
    if (history !== undefined && width > 0) {
      glideZoom(zoomToSee(history, width));
    }
  };

  return { glideTo, getShownTime };
}
