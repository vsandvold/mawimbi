import { type RefObject, useEffect, useRef } from 'react';
import { type HeldChange } from '../selection/partEditor';
import { type TrackStep } from '../selection/trackInFocus';
import { markGestureUsed } from './gestureHints';
import { getDragAmount, getSpread, type Point } from './heldPart';
import {
  type GestureEvent,
  type Intent,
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
/** Longer than a tap, and short enough not to wait for. */
const HOLD_MS = 330;
/** Later than this, the page was busy, and has not heard of a release yet. */
const MAX_DELAY_MS = 50;

const HOLDING: readonly Intent[] = ['lift', 'pitch', 'time', 'length'];

type Swipe = { startedAt: number; fullPx: number; progress: number };

/** What becomes of a selection that is held. */
export type HoldHandlers = {
  onLift: (at: Point) => void;
  /** `at` is where the finger is. `amount` is as in `PartEditor`. */
  onDrag: (kind: HeldChange, amount: number, at: Point) => void;
  /** Whether it was let go. Otherwise, something came in between. */
  onLetGo: (isReleased: boolean) => void;
};

type TimelineGestureOptions = {
  /** What the finger moves over. */
  stageRef: RefObject<HTMLElement | null>;
  /** Where the beam is, as a share of the width. */
  beam: number;
  /** The open drawer, which decides what a gesture can mean. */
  sheet: FocusSheet;
  isLocked: () => boolean;
  /** From -1, the previous track, to 1, the next, and how far up the finger is. */
  onFollowTrack: (progress: number, upPx: number) => void;
  /** With `null`, it stays as it was. */
  onReleaseTrack: (step: TrackStep | null) => void;
  hold: HoldHandlers;
};

/**
 * Tells what a touch on the timeline means, and changes the track when it is a
 * swipe up or down that may do so (spec 014, decision 4). A finger that rests
 * lifts the selection, and what it does then goes to `hold`.
 *
 * `isClaimedRef` tells the scrub to stand down. It stays true until the next
 * touch, so that the click which can follow the release does not start
 * playback.
 */
export function useTimelineGesture(options: TimelineGestureOptions) {
  const { stageRef, beam, sheet, isLocked } = options;
  const latestRef = useRef(options);
  latestRef.current = options;
  const gestureRef = useRef(NO_GESTURE);
  const isClaimedRef = useRef(false);
  const swipeRef = useRef<Swipe>({ startedAt: 0, fullPx: 1, progress: 0 });
  const pointsRef = useRef(new Map<number, Point>());
  const spreadRef = useRef(1);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(holdTimerRef.current), []);

  const dispatch = (event: GestureEvent) => {
    gestureRef.current = nextGesture(gestureRef.current, event);
    isClaimedRef.current = isClaimed(gestureRef.current);
  };

  /** A tap must not become a hold because the page was busy meanwhile. */
  const liftUnlessReleased = (pointerId: number, dueAt: number) => {
    const isLate = performance.now() - dueAt > MAX_DELAY_MS;
    if (!isLate) return lift(pointerId);
    // What the finger did in the meantime comes first.
    holdTimerRef.current = setTimeout(() => lift(pointerId), MAX_DELAY_MS);
  };

  const lift = (pointerId: number) => {
    const at = pointsRef.current.get(pointerId);
    if (!at) return;
    dispatch({ type: 'held', ...at });
    if (gestureRef.current.intent === 'lift') latestRef.current.hold.onLift(at);
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    const { pointerId } = event;
    const at = { x: event.clientX, y: event.clientY };
    clearTimeout(holdTimerRef.current);
    if (gestureRef.current.pointers.length === 0) {
      pointsRef.current.clear();
      const dueAt = performance.now() + HOLD_MS;
      holdTimerRef.current = setTimeout(
        () => liftUnlessReleased(pointerId, dueAt),
        HOLD_MS,
      );
      swipeRef.current = {
        startedAt: event.timeStamp,
        fullPx: stage.height * FULL_SWIPE_SHARE,
        progress: 0,
      };
    }
    pointsRef.current.set(pointerId, at);
    dispatch({
      type: 'down',
      pointerId,
      ...at,
      drawer: sheet,
      isRightOfBeam: event.clientX > stage.left + stage.width * beam,
      isLocked: isLocked(),
    });
    // Only two fingers can have made it that.
    if (gestureRef.current.pointers.length === 2) {
      spreadRef.current = getSpread([...pointsRef.current.values()]);
    }
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const { pointerId, clientX: x, clientY: y } = event;
    if (pointsRef.current.has(pointerId)) {
      pointsRef.current.set(pointerId, { x, y });
    }
    dispatch({ type: 'move', pointerId, x, y });
    const { intent, origin } = gestureRef.current;
    if (intent === 'length') {
      const spread = getSpread([...pointsRef.current.values()]);
      const at = pointsRef.current.get(origin.pointerId)!;
      options.hold.onDrag(intent, spread / spreadRef.current, at);
      return;
    }
    if (intent === 'pitch' || intent === 'time') {
      if (pointerId !== origin.pointerId) return;
      const amount = getDragAmount(intent, origin, { x, y });
      options.hold.onDrag(intent, amount, { x, y });
      return;
    }
    if (intent !== 'track' || pointerId !== origin.pointerId) return;
    const swipe = swipeRef.current;
    const up = origin.y - y;
    swipe.progress = Math.max(-1, Math.min(1, up / swipe.fullPx));
    options.onFollowTrack(swipe.progress, up);
  };

  const handlePointerEnd = (event: React.PointerEvent) => {
    const { pointerId, timeStamp } = event;
    // The browser takes a pointer away to scroll. That is no release.
    const isReleased = event.type === 'pointerup';
    const { intent, drawer, pointers } = gestureRef.current;
    if (!pointers.includes(pointerId)) return;
    clearTimeout(holdTimerRef.current);
    dispatch({ type: isReleased ? 'up' : 'cancel', pointerId });
    pointsRef.current.delete(pointerId);
    if (drawer !== null && isReleased) {
      if (intent === 'zoom') markGestureUsed('pinch');
      if (intent === 'scroll') markGestureUsed('swipe');
    }
    if (gestureRef.current.intent === intent) return;
    if (intent === 'track') {
      const step = isReleased ? getStep(swipeRef.current, timeStamp) : null;
      if (step) markGestureUsed('track');
      options.onReleaseTrack(step);
    } else if (HOLDING.includes(intent)) {
      if (isReleased && intent !== 'lift') markGestureUsed('hold');
      options.hold.onLetGo(isReleased);
    }
  };

  useEffect(() => {
    if (sheet !== null) return;
    clearTimeout(holdTimerRef.current);
    const { intent } = gestureRef.current;
    dispatch({ type: 'drawerClosed' });
    if (intent === 'track') options.onReleaseTrack(null);
    if (HOLDING.includes(intent)) options.hold.onLetGo(false);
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
