import { type RefObject, useEffect, useRef } from 'react';
import { type TrackStep } from '../selection/trackInFocus';
import {
  type GestureEvent,
  isClaimed,
  nextGesture,
  NO_GESTURE,
} from './timelineGesture';
import { type FocusSheet } from './timelineTrackTier';

/** Share of the stage's height that a finger takes from track to track. */
const FULL_SWIPE_SHARE = 0.5;
/** Let go before this much of it, and nothing changes. */
const COMMIT_PROGRESS = 0.5;
/** A flick is enough, however short... */
const FLICK_MS = 260;
/** ...but not a tap that slipped. */
const MIN_FLICK_PX = 24;

type Swipe = { startedAt: number; fullPx: number; progress: number };

type TimelineGestureOptions = {
  /** What the finger moves over. */
  stageRef: RefObject<HTMLElement | null>;
  /** Where the beam is, as a share of the width. */
  beam: number;
  /** The open drawer, which decides what a gesture can mean. */
  sheet: FocusSheet;
  isLocked: () => boolean;
  /** From -1, the previous track, to 1, the next. */
  onFollowTrack: (progress: number) => void;
  /** With `null`, it stays as it was. */
  onReleaseTrack: (step: TrackStep | null) => void;
};

/**
 * Tells what a touch on the timeline means, and changes the track when it is a
 * swipe up or down that may do so (spec 014, decision 4).
 *
 * `isClaimedRef` tells the scrub to stand down. It stays true until the next
 * touch, so that the click which can follow the release does not start
 * playback.
 */
export function useTimelineGesture(options: TimelineGestureOptions) {
  const { stageRef, beam, sheet, isLocked } = options;
  const gestureRef = useRef(NO_GESTURE);
  const isClaimedRef = useRef(false);
  const swipeRef = useRef<Swipe>({ startedAt: 0, fullPx: 1, progress: 0 });

  const dispatch = (event: GestureEvent) => {
    gestureRef.current = nextGesture(gestureRef.current, event);
    isClaimedRef.current = isClaimed(gestureRef.current);
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    if (gestureRef.current.pointers.length === 0) {
      swipeRef.current = {
        startedAt: event.timeStamp,
        fullPx: stage.height * FULL_SWIPE_SHARE,
        progress: 0,
      };
    }
    dispatch({
      type: 'down',
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      drawer: sheet,
      isRightOfBeam: event.clientX > stage.left + stage.width * beam,
      isLocked: isLocked(),
    });
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const { pointerId, clientX: x, clientY: y } = event;
    dispatch({ type: 'move', pointerId, x, y });
    const { intent, origin } = gestureRef.current;
    if (intent !== 'track' || pointerId !== origin.pointerId) return;
    const swipe = swipeRef.current;
    const up = origin.y - y;
    swipe.progress = Math.max(-1, Math.min(1, up / swipe.fullPx));
    options.onFollowTrack(swipe.progress);
  };

  const handlePointerEnd = (event: React.PointerEvent) => {
    const { pointerId, timeStamp } = event;
    // The browser takes a pointer away to scroll. That is no release.
    const isReleased = event.type === 'pointerup';
    const wasSwiping = gestureRef.current.intent === 'track';
    dispatch({ type: isReleased ? 'up' : 'cancel', pointerId });
    const isOver = wasSwiping && gestureRef.current.intent !== 'track';
    if (!isOver) return;
    options.onReleaseTrack(
      isReleased ? getStep(swipeRef.current, timeStamp) : null,
    );
  };

  useEffect(() => {
    if (sheet !== null) return;
    const wasSwiping = gestureRef.current.intent === 'track';
    dispatch({ type: 'drawerClosed' });
    if (wasSwiping) options.onReleaseTrack(null);
    // Only a drawer that closes may trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  return {
    isClaimedRef,
    getIntent: () => gestureRef.current.intent,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
  };
}

function getStep(
  { startedAt, fullPx, progress }: Swipe,
  releasedAt: number,
): TrackStep | null {
  const distance = Math.abs(progress);
  const isFlick =
    releasedAt - startedAt < FLICK_MS && distance * fullPx >= MIN_FLICK_PX;
  if (distance < COMMIT_PROGRESS && !isFlick) return null;
  return progress > 0 ? 'next' : 'previous';
}
