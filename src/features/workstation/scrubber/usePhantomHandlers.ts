import { type RefObject } from 'react';
import { usePlaybackService } from '../../playback/usePlaybackService';
import { useRecordingService } from '../../recording/useRecordingService';

type GestureHandlers = {
  handlePointerDown: (e: React.PointerEvent) => void;
  handlePointerMove: (e: React.PointerEvent) => void;
  handlePointerEnd: (e: React.PointerEvent) => void;
};

type PhantomHandlersOptions = {
  trackSwipeHandlers: GestureHandlers;
  scrubHandlers: GestureHandlers & {
    handleScroll: () => void;
    handleTouchMove: (e: React.TouchEvent) => void;
    handleTouchEnd: () => void;
    handleWheel: (e: React.WheelEvent) => void;
  };
  isTrackSwipingRef: RefObject<boolean>;
  isUserScrubbing: () => boolean;
  onStopRecording: () => void;
};

/** The timeline's gestures as one set of handlers for its PhantomScroller. */
export function usePhantomHandlers({
  trackSwipeHandlers,
  scrubHandlers,
  isTrackSwipingRef,
  isUserScrubbing,
  onStopRecording,
}: PhantomHandlersOptions) {
  const playback = usePlaybackService();
  const recording = useRecordingService();

  // The track swipe runs first so it can lock the axis
  // and set isTrackSwipingRef before the scrub gesture's own distance check
  // sees the same movement (mirrors how isPinchingRef pre-empts a scrub).
  const handlePointerDown = (e: React.PointerEvent) => {
    trackSwipeHandlers.handlePointerDown(e);
    scrubHandlers.handlePointerDown(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    trackSwipeHandlers.handlePointerMove(e);
    scrubHandlers.handlePointerMove(e);
  };

  const handlePointerEnd = (e: React.PointerEvent) => {
    trackSwipeHandlers.handlePointerEnd(e);
    scrubHandlers.handlePointerEnd(e);
  };

  // A native click can still fire after movement crosses the scrub
  // threshold (the browser's own click-vs-drag tolerance doesn't match
  // SCRUB_MOVEMENT_THRESHOLD_PX) — once that movement has registered as a
  // gesture, this is no longer "a tap" per this app's own model (C4: tap
  // toggles, drags seek), so it must not also toggle playback. Checked
  // alongside isTrackSwipingRef directly (not folded into isUserScrubbing,
  // which gates the resync effect in StringTimeline and must stay scoped to the
  // scrub alone — see useTimelineScroll.ts's isUserScrubbing).
  const handleTimelineClick = () => {
    if (isUserScrubbing() || isTrackSwipingRef.current) return;
    if (recording.isCountingIn || recording.isActivelyRecording) {
      onStopRecording();
      return;
    }
    playback.togglePlayback();
  };

  return {
    onClick: handleTimelineClick,
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerEnd: handlePointerEnd,
    onTouchMove: scrubHandlers.handleTouchMove,
    onTouchEnd: scrubHandlers.handleTouchEnd,
    onScroll: scrubHandlers.handleScroll,
    onWheel: scrubHandlers.handleWheel,
  };
}
