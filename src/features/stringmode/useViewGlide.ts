import { useRef } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { smoothstep } from './flowLine';

/** Long enough to follow, short enough not to wait for. */
export const GLIDE_MS = 200;
/** Less is no jump back. */
const MIN_JUMP_S = 0.1;
/** Finite, because `smoothstep` takes an infinite time for none at all. */
const LONG_AGO = -GLIDE_MS;

type ViewGlideOptions = {
  /** What the picture shows without a glide. */
  getTime: () => number;
  syncScrollToTime: (time: number) => void;
  isReduced: boolean;
};

/**
 * Takes the view to another time after a tap or a pinch that asked for it. It
 * glides there, because a sudden jump is confusing (spec 014, decision 9). The
 * sound and the selection are there at once. Only the picture follows.
 */
export function useViewGlide(options: ViewGlideOptions) {
  const playback = usePlaybackService();
  const latestRef = useRef(options);
  latestRef.current = options;
  const glideRef = useRef({ from: 0, startedAt: LONG_AGO });
  const goalRef = useRef(0);

  const getShare = () => {
    const passed = performance.now() - glideRef.current.startedAt;
    return smoothstep(0, GLIDE_MS, passed);
  };

  const getShownTime = () => {
    const { getTime, isReduced } = latestRef.current;
    const goal = getTime();
    const before = goalRef.current;
    goalRef.current = goal;
    // A loop begins again. It is no tap, but would be as sudden.
    if (playback.isLooping && before - goal > MIN_JUMP_S && !isReduced) {
      glideRef.current = { from: before, startedAt: performance.now() };
    }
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
