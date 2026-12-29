// How far a finger has to go to change what it holds (spec 014, decision 4).

import { type HeldChange } from '../selection/partEditor';
import { SCRUB_MOVEMENT_THRESHOLD_PX } from './scrubGesture';

export type Point = { x: number; y: number };

const PX_PER_SEMITONE = 13;
/** Half a beat, or a moment off the beat. */
const PX_PER_TIME_STEP = 24;
/** Fingers closer than this would make any movement a large one. */
const MIN_SPREAD_PX = 40;

/**
 * In steps, higher or later if positive. Counted from where the movement was
 * far enough to mean something, so that nothing jumps.
 */
export function getDragAmount(
  kind: Exclude<HeldChange, 'length'>,
  origin: Point,
  { x, y }: Point,
): number {
  const [distance, pxPerStep] =
    kind === 'pitch'
      ? [origin.y - y, PX_PER_SEMITONE]
      : [x - origin.x, PX_PER_TIME_STEP];
  const passed = Math.max(0, Math.abs(distance) - SCRUB_MOVEMENT_THRESHOLD_PX);
  return (Math.sign(distance) * passed) / pxPerStep;
}

export function getSpread([a, b]: readonly Point[]): number {
  return Math.max(MIN_SPREAD_PX, Math.hypot(a.x - b.x, a.y - b.y));
}
