import { type RefObject } from 'react';
import { type TimelineScroller } from '../workstation/scrubber/useTimelineScroll';

/** What a "line" of wheel movement is worth where wheels count in lines. */
const PIXELS_PER_LINE = 16;

/**
 * Time from left to right (spec 010, decision 10): dragging left goes later.
 * The scroller is only an input device. Nothing on screen moves with it.
 */
export function createHorizontalScroller(
  phantomRef: RefObject<HTMLDivElement | null>,
): TimelineScroller {
  let ownPosition = 0;
  return {
    moveTo: (time, pixelsPerSecond) => {
      const phantom = phantomRef.current;
      if (!phantom) return;
      const position = Math.trunc(time * pixelsPerSecond);
      if (phantom.scrollLeft !== position) phantom.scrollLeft = position;
      ownPosition = phantom.scrollLeft; // the browser may have cut it off
    },
    readTime: (pixelsPerSecond) => {
      const phantom = phantomRef.current;
      if (!phantom) return null;
      // Safari reports positions beyond the ends while it bounces.
      const end = phantom.scrollWidth - phantom.clientWidth;
      const position = Math.min(Math.max(phantom.scrollLeft, 0), end);
      return position / pixelsPerSecond;
    },
    isAtEnd: () => {
      const phantom = phantomRef.current;
      if (!phantom) return false;
      const end = phantom.scrollWidth - phantom.clientWidth;
      return Math.ceil(phantom.scrollLeft) >= end;
    },
    // The browser scrolls sideways for a trackpad, but not for a wheel. The
    // wheel keeps its direction in time from the runway: up is later.
    handleWheel: (event) => {
      const phantom = phantomRef.current;
      const isSideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!phantom || isSideways) return;
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_LINE : 1;
      phantom.scrollLeft -= event.deltaY * unit;
    },
    isMovedByUser: () =>
      phantomRef.current !== null &&
      phantomRef.current.scrollLeft !== ownPosition,
    // Scrolls are reported at the start of a frame, before its callbacks. On a
    // slow device the next frame can be later than any fixed pause.
    afterScrolls: (callback) => {
      const frame = requestAnimationFrame(callback);
      return () => cancelAnimationFrame(frame);
    },
  };
}
