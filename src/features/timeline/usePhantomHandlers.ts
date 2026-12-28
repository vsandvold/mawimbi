import { type RefObject } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';

type GestureHandlers = {
  handlePointerDown: (e: React.PointerEvent) => void;
  handlePointerMove: (e: React.PointerEvent) => void;
  handlePointerEnd: (e: React.PointerEvent) => void;
};

type PhantomHandlersOptions = {
  /** Asked in this order: the first says what the touch means. */
  gestureHandlers: GestureHandlers;
  dragHandlers: GestureHandlers;
  scrubHandlers: GestureHandlers & {
    handleScroll: () => void;
    handleTouchMove: (e: React.TouchEvent) => void;
    handleTouchEnd: () => void;
    handleWheel: (e: React.WheelEvent) => void;
  };
  isClaimedRef: RefObject<boolean>;
  isUserScrubbing: () => boolean;
  onStopRecording: () => void;
};

/** The timeline's gestures as one set of handlers for its PhantomScroller. */
export function usePhantomHandlers({
  gestureHandlers,
  dragHandlers,
  scrubHandlers,
  isClaimedRef,
  isUserScrubbing,
  onStopRecording,
}: PhantomHandlersOptions) {
  const playback = usePlaybackService();
  const recording = useRecordingService();

  // What the touch means has to be known before the scrub's own distance check
  // sees the same movement (mirrors how isPinchingRef pre-empts a scrub). The
  // scrub comes last: when it pauses, the drag has already moved.
  const handlePointerDown = (e: React.PointerEvent) => {
    gestureHandlers.handlePointerDown(e);
    dragHandlers.handlePointerDown(e);
    scrubHandlers.handlePointerDown(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    gestureHandlers.handlePointerMove(e);
    dragHandlers.handlePointerMove(e);
    scrubHandlers.handlePointerMove(e);
  };

  const handlePointerEnd = (e: React.PointerEvent) => {
    gestureHandlers.handlePointerEnd(e);
    dragHandlers.handlePointerEnd(e);
    scrubHandlers.handlePointerEnd(e);
  };

  // A native click can still fire after movement crosses the scrub
  // threshold (the browser's own click-vs-drag tolerance doesn't match
  // SCRUB_MOVEMENT_THRESHOLD_PX) — once that movement has registered as a
  // gesture, this is no longer "a tap" per this app's own model (C4: tap
  // toggles, drags seek), so it must not also toggle playback. Checked
  // alongside isClaimedRef directly (not folded into isUserScrubbing,
  // which gates the resync effect in StringTimeline and must stay scoped to the
  // scrub alone — see useTimelineScroll.ts's isUserScrubbing).
  const handleTimelineClick = () => {
    if (isUserScrubbing() || isClaimedRef.current) return;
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
