import { type RefObject, useEffect, useRef } from 'react';
import { useRecordingService } from '../recording/useRecordingService';
import { useZoom } from './useZoom';

const WHEEL_ZOOM_FACTOR = 0.05;
/** A wheel, or a pinch on a trackpad, does not say when it is over. */
const WHEEL_END_MS = 300;

export type ZoomEndHandlers = {
  /** The fingers have let go, and the zoom is not what it was. */
  onZoomEnd: () => void;
  onTouch: () => void;
};

export function useTimelineZoom(
  ref: RefObject<HTMLDivElement | null>,
  /** Whether the fingers are busy with something else. */
  isClaimedRef: RefObject<boolean>,
  handlers: ZoomEndHandlers,
): {
  isPinchingRef: RefObject<boolean>;
} {
  const recording = useRecordingService();
  const zoom = useZoom();
  const isPinchingRef = useRef(false);
  const initialDistanceRef = useRef(0);
  const initialPPSRef = useRef(0);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let wheelTimer: ReturnType<typeof setTimeout> | undefined;

    const handleTouchStart = (e: TouchEvent) => {
      clearTimeout(wheelTimer);
      handlersRef.current.onTouch();
      if (isClaimedRef.current) return;
      if (e.touches.length === 2 && !recording.isRecording) {
        isPinchingRef.current = true;
        initialDistanceRef.current = getTouchDistance(
          e.touches[0],
          e.touches[1],
        );
        initialPPSRef.current = zoom.pixelsPerSecond;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && isPinchingRef.current) {
        e.preventDefault();
        const distance = getTouchDistance(e.touches[0], e.touches[1]);
        const scale = distance / initialDistanceRef.current;
        zoom.setZoom(initialPPSRef.current * scale);
      }
    };

    const handleTouchEnd = () => {
      const wasPinching = isPinchingRef.current;
      isPinchingRef.current = false;
      if (wasPinching && zoom.pixelsPerSecond !== initialPPSRef.current) {
        handlersRef.current.onZoomEnd();
      }
    };

    // touchcancel (OS gesture takeover, incoming call, permission prompt)
    // ends a touch without a matching touchend — without this, isPinchingRef
    // would stick true forever, which (mawimbi#476) permanently blocks
    // single-finger scrubbing once the scrub controller starts reading it.
    // Same class of bug as the missing pointercancel handling fixed for
    // PhantomScroller in mawimbi#472/#474, applied to this separate native
    // touch-listener path.
    const handleTouchCancel = handleTouchEnd;

    const handleWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && !recording.isRecording) {
        e.preventDefault();
        const direction = e.deltaY > 0 ? -1 : 1;
        const factor = 1 + direction * WHEEL_ZOOM_FACTOR;
        zoom.setZoom(zoom.pixelsPerSecond * factor);
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(
          () => handlersRef.current.onZoomEnd(),
          WHEEL_END_MS,
        );
      }
    };

    element.addEventListener('touchstart', handleTouchStart, { passive: true });
    element.addEventListener('touchmove', handleTouchMove, { passive: false });
    element.addEventListener('touchend', handleTouchEnd);
    element.addEventListener('touchcancel', handleTouchCancel);
    element.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      clearTimeout(wheelTimer);
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
      element.removeEventListener('touchcancel', handleTouchCancel);
      element.removeEventListener('wheel', handleWheel);
    };
    // Hook objects reference stable service singletons via getters
  }, [ref]); // eslint-disable-line react-hooks/exhaustive-deps

  return { isPinchingRef };
}

function getTouchDistance(a: Touch, b: Touch): number {
  const dx = a.clientX - b.clientX;
  const dy = a.clientY - b.clientY;
  return Math.sqrt(dx * dx + dy * dy);
}
