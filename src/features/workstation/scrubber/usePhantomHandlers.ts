import { type RefObject } from 'react';
import { usePlaybackService } from '../../playback/usePlaybackService';
import { useRecordingService } from '../../recording/useRecordingService';

type GestureHandlers = {
  handlePointerDown: (e: React.PointerEvent) => void;
  handlePointerMove: (e: React.PointerEvent) => void;
  handlePointerEnd: () => void;
};

type PhantomHandlersOptions = {
  trackCycleHandlers: GestureHandlers;
  scrubHandlers: GestureHandlers & {
    handleScroll: () => void;
    handleTouchMove: (e: React.TouchEvent) => void;
    handleTouchEnd: () => void;
    handleWheel: (e: React.WheelEvent) => void;
  };
  isTrackCyclingRef: RefObject<boolean>;
  isUserScrubbing: () => boolean;
  onStopRecording: () => void;
};

/** The timeline's gestures as one set of handlers for its PhantomScroller. */
export function usePhantomHandlers({
  trackCycleHandlers,
  scrubHandlers,
  isTrackCyclingRef,
  isUserScrubbing,
  onStopRecording,
}: PhantomHandlersOptions) {
  const playback = usePlaybackService();
  const recording = useRecordingService();

  // The track-cycle gesture recognizer runs first so it can lock the axis
  // and set isTrackCyclingRef before the scrub gesture's own distance check
  // sees the same movement (mirrors how isPinchingRef pre-empts a scrub).
  const handlePointerDown = (e: React.PointerEvent) => {
    trackCycleHandlers.handlePointerDown(e);
    scrubHandlers.handlePointerDown(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    trackCycleHandlers.handlePointerMove(e);
    scrubHandlers.handlePointerMove(e);
  };

  const handlePointerEnd = () => {
    trackCycleHandlers.handlePointerEnd();
    scrubHandlers.handlePointerEnd();
  };

  // A native click can still fire after movement crosses the scrub
  // threshold (the browser's own click-vs-drag tolerance doesn't match
  // SCRUB_MOVEMENT_THRESHOLD_PX) — once that movement has registered as a
  // gesture, this is no longer "a tap" per this app's own model (C4: tap
  // toggles, drags seek), so it must not also toggle playback. Checked
  // alongside isTrackCyclingRef directly (not folded into isUserScrubbing,
  // which gates the resync effect in StringTimeline and must stay scoped to the
  // scrub alone — see useTimelineScroll.ts's isUserScrubbing).
  const handleTimelineClick = () => {
    if (isUserScrubbing() || isTrackCyclingRef.current) return;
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
