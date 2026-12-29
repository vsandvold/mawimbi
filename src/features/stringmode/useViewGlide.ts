import { useRef } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { smoothstep } from './flowLine';

/** Long enough to follow, short enough not to wait for. */
const GLIDE_MS = 200;
/** Finite, because `smoothstep` takes an infinite time for none at all. */
const LONG_AGO = -GLIDE_MS;

type ViewGlideOptions = {
  /** What the picture shows without a glide. */
  getTime: () => number;
  syncScrollToTime: (time: number) => void;
  isReduced: boolean;
};

/**
 * Takes the view to another time after a tap that asked for it. It
 * glides there, because a sudden jump is confusing (spec 014, decision 9). The
 * sound and the selection are there at once. Only the picture follows.
 */
export function useViewGlide(options: ViewGlideOptions) {
  const playback = usePlaybackService();
  const latestRef = useRef(options);
  latestRef.current = options;
  const glideRef = useRef({ from: 0, startedAt: LONG_AGO });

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

  const glideTo = (time: number) => {
    const { syncScrollToTime, isReduced } = latestRef.current;
    const from = getShownTime();
    playback.seekTo(time);
    syncScrollToTime(time);
    const startedAt = isReduced ? LONG_AGO : performance.now();
    glideRef.current = { from, startedAt };
  };

  return { glideTo, getShownTime };
}
