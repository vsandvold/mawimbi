import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTimelineScroll } from '../../workstation/scrubber/useTimelineScroll';
import { createHorizontalScroller } from '../horizontalScroller';

const playback = vi.hoisted(() => ({
  isPlaying: false,
  playbackState: 'paused',
  transportTime: 0,
  commandEpoch: 0,
  seekTo: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
}));
vi.mock('../../playback/usePlaybackService', () => ({
  usePlaybackService: () => playback,
}));
vi.mock('../../recording/useRecordingService', () => ({
  useRecordingService: () => ({ isActivelyRecording: false }),
}));

const PIXELS_PER_SECOND = 200;
const DEBOUNCE_MS = 200;
const FRAME_MS = 16;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('seeks once the timeline has come to rest', () => {
  const { phantom, result } = mountScroller();
  act(() => result.current.handleWheel(sidewaysWheel()));
  scrollTo(phantom, 100, result.current.handleScroll);
  vi.advanceTimersByTime(DEBOUNCE_MS + FRAME_MS);
  expect(playback.seekTo).toHaveBeenCalledExactlyOnceWith(0.5);
});

// The browser scrolls by itself, and tells with its next frame. On a slow
// device that is later than the pause that ends a gesture.
it('waits for a frame that is late', () => {
  const frames = holdFrames();
  const { phantom, result } = mountScroller();
  act(() => result.current.handleWheel(sidewaysWheel()));
  vi.advanceTimersByTime(2 * DEBOUNCE_MS);
  expect(playback.seekTo).not.toHaveBeenCalled();

  scrollTo(phantom, 100, result.current.handleScroll);
  frames.run();
  expect(playback.seekTo).not.toHaveBeenCalled();
  vi.advanceTimersByTime(DEBOUNCE_MS);
  frames.run();
  expect(playback.seekTo).toHaveBeenCalledExactlyOnceWith(0.5);
});

it('follows momentum that goes on after the seek', () => {
  const { phantom, result } = mountScroller();
  act(() => result.current.handleWheel(sidewaysWheel()));
  scrollTo(phantom, 100, result.current.handleScroll);
  vi.advanceTimersByTime(DEBOUNCE_MS + FRAME_MS);
  scrollTo(phantom, 300, result.current.handleScroll);
  vi.advanceTimersByTime(DEBOUNCE_MS + FRAME_MS);
  expect(playback.seekTo).toHaveBeenLastCalledWith(1.5);
  expect(playback.seekTo).toHaveBeenCalledTimes(2);
});

it('does not take its own scrolling for the user', () => {
  const { phantom, result } = mountScroller();
  act(() => result.current.syncScrollToTime(2.5));
  scrollTo(phantom, phantom.scrollLeft, result.current.handleScroll);
  vi.advanceTimersByTime(DEBOUNCE_MS + FRAME_MS);
  expect(phantom.scrollLeft).toBe(500);
  expect(playback.seekTo).not.toHaveBeenCalled();
});

it('does not seek after it is gone', () => {
  const frames = holdFrames();
  const { result, unmount } = mountScroller();
  act(() => result.current.handleWheel(sidewaysWheel()));
  vi.advanceTimersByTime(DEBOUNCE_MS);
  unmount();
  frames.run();
  expect(playback.seekTo).not.toHaveBeenCalled();
});

function mountScroller() {
  const phantom = document.createElement('div');
  Object.defineProperty(phantom, 'scrollWidth', { value: 2000 });
  Object.defineProperty(phantom, 'clientWidth', { value: 400 });
  const scroller = createHorizontalScroller({ current: phantom });
  const hook = renderHook(() =>
    useTimelineScroll({
      scroller,
      pixelsPerSecond: PIXELS_PER_SECOND,
      isPinchingRef: { current: false },
      isTrackCyclingRef: { current: false },
    }),
  );
  return { phantom, ...hook };
}

function sidewaysWheel(): React.WheelEvent {
  return { deltaX: 100, deltaY: 0 } as React.WheelEvent;
}

function scrollTo(phantom: HTMLElement, left: number, notify: () => void) {
  phantom.scrollLeft = left;
  notify();
}

/** Frames come only when asked for. */
function holdFrames() {
  const waiting = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    waiting.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) =>
    waiting.delete(handle),
  );
  return {
    run: () => {
      const due = [...waiting.values()];
      waiting.clear();
      due.forEach((callback) => callback(performance.now()));
    },
  };
}
