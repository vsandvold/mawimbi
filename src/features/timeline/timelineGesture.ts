/**
 * What a touch on the timeline means (specs 014, decision 4, and 016). Every gesture has
 * one intent at a time, and which ones there are depends on the open drawer.
 *
 * A pure state machine. `useTimelineGesture` feeds it, and acts on what it
 * says. How a scroll then becomes a seek is up to `scrubGesture`.
 */

import { SCRUB_MOVEMENT_THRESHOLD_PX } from './scrubGesture';
import { type FocusSheet } from './timelineTrackTier';

export type Intent =
  /** A finger that has not moved. Let go like this, it is a tap. */
  | 'undecided'
  | 'scroll'
  | 'zoom'
  /** Changes the track in focus. */
  | 'track'
  /** Holds the selection, and changes nothing yet. */
  | 'lift'
  /** Changes what it holds. The panel says how. */
  | 'change'
  /** Means nothing until all fingers are gone, not even a tap. */
  | 'nothing';

export type Gesture = {
  intent: Intent;
  drawer: FocusSheet;
  isRightOfBeam: boolean;
  isLocked: boolean;
  /** The finger that decides, and where it landed, or was when it lifted. */
  origin: { pointerId: number; x: number; y: number };
  pointers: readonly number[];
  /**
   * Whether a change goes along time or across. The direction that it begins
   * in counts until it is let go.
   */
  isAcross: boolean;
};

export type GestureEvent =
  | {
      type: 'down';
      pointerId: number;
      x: number;
      y: number;
      drawer: FocusSheet;
      isRightOfBeam: boolean;
      isLocked: boolean;
    }
  | { type: 'move'; pointerId: number; x: number; y: number }
  /** The finger has rested for as long as a hold takes, and is here now. */
  | { type: 'held'; x: number; y: number }
  | { type: 'up'; pointerId: number }
  /** The browser or the system took the pointer away. */
  | { type: 'cancel'; pointerId: number }
  | { type: 'drawerClosed' };

/** Intents that change something once let go, and nothing if interrupted. */
const CHANGING: readonly Intent[] = ['track', 'lift', 'change'];

export const NO_GESTURE: Gesture = {
  intent: 'undecided',
  drawer: null,
  isRightOfBeam: false,
  isLocked: false,
  origin: { pointerId: -1, x: 0, y: 0 },
  pointers: [],
  isAcross: false,
};

export function nextGesture(gesture: Gesture, event: GestureEvent): Gesture {
  switch (event.type) {
    case 'down':
      return putDown(gesture, event);
    case 'move':
      return move(gesture, event);
    case 'held':
      return hold(gesture, event);
    case 'up':
    case 'cancel':
      return lift(gesture, event.pointerId);
    case 'drawerClosed':
      // Its fingers may go with what they were on.
      return { ...endChange(gesture), drawer: null, pointers: [] };
  }
}

/** Whether the gesture is about something else than moving through time. */
export function isClaimed({ intent }: Gesture): boolean {
  return intent === 'nothing' || CHANGING.includes(intent);
}

function putDown(
  gesture: Gesture,
  event: Extract<GestureEvent, { type: 'down' }>,
): Gesture {
  const { pointerId, x, y, drawer, isRightOfBeam, isLocked } = event;
  // A pointer that lands again was let go where nobody saw it.
  const isLost = gesture.pointers.includes(pointerId);
  if (gesture.pointers.length === 0 || isLost) {
    return {
      intent: 'undecided',
      drawer,
      isRightOfBeam,
      isLocked,
      origin: { pointerId, x, y },
      pointers: [pointerId],
      isAcross: false,
    };
  }
  const pointers = [...gesture.pointers, pointerId];
  return { ...gesture, pointers, intent: withSecondFinger(gesture.intent) };
}

/** A palm that brushes the screen must not end a change that is under way. */
function withSecondFinger(intent: Intent): Intent {
  return CHANGING.includes(intent) ? intent : 'zoom';
}

function move(
  gesture: Gesture,
  { pointerId, x, y }: Extract<GestureEvent, { type: 'move' }>,
): Gesture {
  const { intent, origin } = gesture;
  const isOpen = intent === 'undecided' || intent === 'lift';
  // A mouse also moves while nothing is pressed.
  const isDown = gesture.pointers.includes(pointerId);
  if (!isOpen || !isDown || pointerId !== origin.pointerId) return gesture;
  const alongTime = Math.abs(x - origin.x);
  const acrossTime = Math.abs(y - origin.y);
  if (Math.hypot(alongTime, acrossTime) < SCRUB_MOVEMENT_THRESHOLD_PX) {
    return gesture;
  }
  const isAcross = acrossTime >= alongTime;
  if (intent === 'lift') {
    return { ...gesture, intent: 'change', isAcross };
  }
  // While recording, a tap that slipped still has to stop the take.
  if (gesture.isLocked) return gesture;
  if (!isAcross) return { ...gesture, intent: 'scroll' };
  const isTrackSwipe = gesture.drawer !== null && gesture.isRightOfBeam;
  return { ...gesture, intent: isTrackSwipe ? 'track' : 'nothing' };
}

function hold(
  gesture: Gesture,
  { x, y }: Extract<GestureEvent, { type: 'held' }>,
): Gesture {
  const { intent, drawer, isRightOfBeam, isLocked, pointers } = gesture;
  const canLift =
    intent === 'undecided' &&
    pointers.length === 1 &&
    drawer === 'edit' &&
    !isRightOfBeam &&
    !isLocked;
  const origin = { ...gesture.origin, x, y };
  return canLift ? { ...gesture, intent: 'lift', origin } : gesture;
}

function lift(gesture: Gesture, pointerId: number): Gesture {
  if (!gesture.pointers.includes(pointerId)) return gesture;
  const pointers = gesture.pointers.filter((id) => id !== pointerId);
  const isOver = pointerId === gesture.origin.pointerId;
  return { ...(isOver ? endChange(gesture) : gesture), pointers };
}

/**
 * What was changed is over. The click that can follow must not play, and the
 * other finger must not begin something new.
 */
function endChange(gesture: Gesture): Gesture {
  return CHANGING.includes(gesture.intent)
    ? { ...gesture, intent: 'nothing' }
    : gesture;
}
