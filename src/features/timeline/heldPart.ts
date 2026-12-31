// How far a finger went with what it holds (spec 016).

import { SCRUB_MOVEMENT_THRESHOLD_PX } from './scrubGesture';

export type Point = { x: number; y: number };

/**
 * In pixels, up or right if positive, as on a slider. Counted from where the
 * movement was far enough to mean something, so that nothing jumps.
 */
export function getDragDistance(
  origin: Point,
  { x, y }: Point,
  isAcross: boolean,
): number {
  const distance = isAcross ? origin.y - y : x - origin.x;
  const passed = Math.max(0, Math.abs(distance) - SCRUB_MOVEMENT_THRESHOLD_PX);
  return Math.sign(distance) * passed;
}
