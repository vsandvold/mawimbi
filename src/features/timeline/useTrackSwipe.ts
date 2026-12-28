import { type RefObject, useRef } from 'react';
import { type TrackStep } from '../selection/trackInFocus';
import { SCRUB_MOVEMENT_THRESHOLD_PX } from './scrubGesture';

/** Share of the stage's height that a finger takes from track to track. */
const FULL_SWIPE_SHARE = 0.5;
/** Let go before this much of it, and nothing changes. */
const COMMIT_PROGRESS = 0.5;
/** A flick is enough, however short... */
const FLICK_MS = 260;
/** ...but not a tap that slipped. */
const MIN_FLICK_PX = 24;

type Swipe = {
  pointerId: number;
  x: number;
  y: number;
  startedAt: number;
  fullPx: number;
  isAtRight: boolean;
  progress: number;
};

type TrackSwipeOptions = {
  /** What the finger moves over. */
  stageRef: RefObject<HTMLElement | null>;
  /** Where the beam is, as a share of the width. */
  beam: number;
  isLocked: () => boolean;
  /** From -1, the previous track, to 1, the next. */
  onFollow: (progress: number) => void;
  /** With `null`, it stays as it was. */
  onRelease: (step: TrackStep | null) => void;
};

/**
 * A swipe up or down to the right of the beam changes the track and follows
 * the finger (spec 013, N6). Left of the beam it does nothing.
 *
 * The first movement decides: across time it is a swipe, and along time it is
 * left to the scrub. `isSwipingRef` tells the scrub to stand down. It stays
 * true until the next touch, so that the click which can follow the release
 * does not start playback.
 */
export function useTrackSwipe(options: TrackSwipeOptions) {
  const isSwipingRef = useRef(false);
  const swipeRef = useRef<Swipe | null>(null);
  const isDecidedRef = useRef(false);
  const pointersRef = useRef(new Set<number>());

  const handlePointerDown = (event: React.PointerEvent) => {
    const pointers = pointersRef.current;
    pointers.add(event.pointerId);
    if (pointers.size > 1) {
      // Two fingers mean something else, but a palm that brushes the screen
      // must not end a swipe that is under way.
      if (!isSwipingRef.current) swipeRef.current = null;
      return;
    }
    isSwipingRef.current = false;
    isDecidedRef.current = false;
    const stage = options.stageRef.current?.getBoundingClientRect();
    if (!stage || options.isLocked()) return;
    swipeRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      fullPx: stage.height * FULL_SWIPE_SHARE,
      isAtRight: event.clientX > stage.left + stage.width * options.beam,
      progress: 0,
    };
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const swipe = swipeRef.current;
    if (swipe?.pointerId !== event.pointerId) return;
    const x = event.clientX - swipe.x;
    const up = swipe.y - event.clientY;
    if (!isDecidedRef.current) {
      if (Math.hypot(x, up) < SCRUB_MOVEMENT_THRESHOLD_PX) return;
      isDecidedRef.current = true;
      isSwipingRef.current = Math.abs(up) >= Math.abs(x);
    }
    if (!isSwipingRef.current || !swipe.isAtRight) return;
    swipe.progress = Math.max(-1, Math.min(1, up / swipe.fullPx));
    options.onFollow(swipe.progress);
  };

  const handlePointerEnd = (event: React.PointerEvent) => {
    pointersRef.current.delete(event.pointerId);
    const swipe = swipeRef.current;
    if (swipe?.pointerId !== event.pointerId) return;
    swipeRef.current = null;
    if (!isSwipingRef.current || !swipe.isAtRight) return;
    const { progress, startedAt, fullPx } = swipe;
    const distance = Math.abs(progress);
    const isFlick =
      event.timeStamp - startedAt < FLICK_MS &&
      distance * fullPx >= MIN_FLICK_PX;
    // The browser takes a pointer away to scroll. That is no release.
    const isReleased = event.type === 'pointerup';
    const isFarEnough = distance >= COMMIT_PROGRESS || isFlick;
    const step = progress > 0 ? 'next' : 'previous';
    options.onRelease(isReleased && isFarEnough ? step : null);
  };

  return {
    isSwipingRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
  };
}
