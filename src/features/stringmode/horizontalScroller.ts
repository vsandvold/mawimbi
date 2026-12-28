import { type RefObject } from 'react';
import { type TimelineScroller } from '../timeline/useTimelineScroll';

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
  let askedPosition = 0;
  let asked = { time: 0, pixelsPerSecond: 0 };
  return {
    moveTo: (time, pixelsPerSecond) => {
      const phantom = phantomRef.current;
      if (!phantom) return;
      askedPosition = time * pixelsPerSecond;
      asked = { time, pixelsPerSecond };
      const position = Math.trunc(askedPosition);
      if (phantom.scrollLeft !== position) phantom.scrollLeft = position;
      ownPosition = phantom.scrollLeft; // the browser may have cut it off
    },
    readTime: (pixelsPerSecond) => {
      const phantom = phantomRef.current;
      if (!phantom) return null;
      // Safari reports positions beyond the ends while it bounces.
      const end = phantom.scrollWidth - phantom.clientWidth;
      const position = Math.min(Math.max(phantom.scrollLeft, 0), end);
      // Zoomed out, a pixel can be a second. Where nobody has moved it, the
      // time that was asked for is the exact one.
      const isUnmoved =
        phantom.scrollLeft === Math.trunc(askedPosition) &&
        asked.pixelsPerSecond === pixelsPerSecond;
      if (isUnmoved) return asked.time;
      return position / pixelsPerSecond;
    },
    isAtEnd: () => {
      const phantom = phantomRef.current;
      if (!phantom) return false;
      const end = phantom.scrollWidth - phantom.clientWidth;
      // The browser rounds the end to a pixel, and with a whole song in view a
      // pixel is seconds. Better a little late than cutting off the music.
      return askedPosition >= end + 1;
    },
    // The browser scrolls sideways for a trackpad, but not for a wheel. Up is
    // later.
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
