import { type RefObject, useEffect, useRef } from 'react';
import { SCRUB_MOVEMENT_THRESHOLD_PX } from './scrubGesture';
import { type Intent } from './timelineGesture';

/** How long the momentum lasts: the distance is the speed times this. */
const GLIDE_MS = 325;
/** Only the last movement before the release counts for the momentum. */
const SPEED_WINDOW_MS = 80;
/** Slower than this per ms, the finger had come to rest. */
const MIN_GLIDE_SPEED = 0.05;
const GLIDE_END_PX = 0.5;

type Sample = { x: number; at: number };

/**
 * Moves the timeline with the finger while a drawer is open.
 *
 * What the browser may do with a touch is fixed when the finger lands. With
 * its own scrolling, it could take away a finger that holds something (spec
 * 014, decision 4). So there the browser scrolls nothing, and this does.
 */
export function useDragScroll(
  phantomRef: RefObject<HTMLElement | null>,
  isEnabled: boolean,
  getIntent: () => Intent,
) {
  const landedAtRef = useRef(0);
  const samplesRef = useRef<Sample[]>([]);
  // Less than a pixel can get lost with each step.
  const remainderRef = useRef(0);
  const glideRef = useRef(0);

  const stopGlide = () => cancelAnimationFrame(glideRef.current);
  useEffect(() => stopGlide, [isEnabled]);

  const scrollBy = (px: number) => {
    const phantom = phantomRef.current;
    if (!phantom) return;
    const position = phantom.scrollLeft + px + remainderRef.current;
    phantom.scrollLeft = position;
    const rest = position - phantom.scrollLeft;
    remainderRef.current = Math.abs(rest) < 1 ? rest : 0; // more is an end
  };

  const glide = (speed: number) => {
    let left = speed * GLIDE_MS;
    let last = performance.now();
    const step = (now: number) => {
      const next = left * Math.exp(-Math.max(0, now - last) / GLIDE_MS);
      last = Math.max(last, now);
      scrollBy(left - next);
      left = next;
      if (Math.abs(left) > GLIDE_END_PX) {
        glideRef.current = requestAnimationFrame(step);
      }
    };
    glideRef.current = requestAnimationFrame(step);
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    stopGlide();
    landedAtRef.current = event.clientX;
    samplesRef.current = [];
    remainderRef.current = 0;
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!isEnabled || getIntent() !== 'scroll') return;
    const samples = samplesRef.current;
    const x = event.clientX;
    const last = samples.at(-1)?.x ?? passThreshold(landedAtRef.current, x);
    samples.push({ x, at: event.timeStamp });
    scrollBy(last - x);
  };

  const handlePointerEnd = (event: React.PointerEvent) => {
    const samples = samplesRef.current;
    samplesRef.current = [];
    const isReleased = event.type === 'pointerup';
    if (!isEnabled || !isReleased || getIntent() !== 'scroll') return;
    const speed = getSpeed(samples, event.timeStamp);
    if (Math.abs(speed) > MIN_GLIDE_SPEED) glide(speed);
  };

  return { handlePointerDown, handlePointerMove, handlePointerEnd };
}

/** Where the finger was when it had moved far enough to mean something. */
function passThreshold(from: number, to: number): number {
  const passed = from + Math.sign(to - from) * SCRUB_MOVEMENT_THRESHOLD_PX;
  return Math.abs(to - from) > SCRUB_MOVEMENT_THRESHOLD_PX ? passed : to;
}

/** In pixels of the timeline per ms, towards later. */
function getSpeed(samples: Sample[], releasedAt: number): number {
  const recent = samples.filter(({ at }) => releasedAt - at < SPEED_WINDOW_MS);
  const [first] = recent;
  const last = recent.at(-1);
  if (!first || !last || first === last) return 0;
  return (first.x - last.x) / (releasedAt - first.at);
}
