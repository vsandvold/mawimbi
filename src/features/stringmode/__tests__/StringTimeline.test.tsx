// The timeline's input and transport, with the real services. jsdom has no
// WebGL, so this is also what a browser without it gets: no picture, and
// everything else.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AudioService from '../../audio/AudioService';
import { resetAllSignals } from '../../tracks/__tests__/testUtils';
import {
  getTrackInFocus,
  isMixInFocus,
  resetFocus,
  setTrackInFocus,
} from '../../selection/trackInFocus';
import { type FocusSheet } from '../../timeline/timelineTrackTier';
import StringTimeline, { type StringTimelineHandle } from '../StringTimeline';

const { playbackService, recordingService } = AudioService.getInstance();

const PIXELS_PER_SECOND = 200;
const VISIBLE_HEIGHT = 200;
const VISIBLE_WIDTH = 500;
/** Longer than the pause that ends a gesture, and a frame. */
const PAST_DEBOUNCE_MS = 250;
const FRAME_MS = 16;
const PROJECT_SECONDS = 7.5;

const NO_BEATS: number[] = [];

const tracks = ['track-1', 'track-2'].map((trackId, index) => ({
  trackId,
  index,
  startTime: 0,
  color: { r: 0, g: 0, b: 0 },
  fileName: trackId,
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(playbackService, 'getEngineTime').mockReturnValue(1);
});
afterEach(() => {
  act(resetAllSignals);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('says why there is no picture', () => {
  mount();
  expect(screen.getByRole('status')).toHaveTextContent('no WebGL 2');
});

it('ends where the drawer begins', () => {
  const { phantom } = mount({ drawerHeight: 280 });
  expect(phantom.style.bottom).toBe('calc(280px + var(--screen-bottom))');
});

describe('the position', () => {
  it('follows playback', () => {
    const { phantom } = mount({ playing: true });
    frame();
    expect(playbackService.transportTime).toBe(1);
    expect(phantom.scrollLeft).toBe(PIXELS_PER_SECOND);
  });

  it('is set by the handle', () => {
    const { phantom, handle } = mount();
    act(() => handle.current!.syncScrollToTime(2.5));
    expect(phantom.scrollLeft).toBe(2.5 * PIXELS_PER_SECOND);
  });

  it('goes back to the start on rewind, even when paused', () => {
    playbackService.seekTo(2.5);
    const { phantom } = mount({ playing: true });
    act(() => playbackService.pause());
    // Where the engine is, see above.
    expect(phantom.scrollLeft).toBe(PIXELS_PER_SECOND);
    act(() => playbackService.rewind());
    expect(phantom.scrollLeft).toBe(0);
  });

  it('is put right when the project gets longer', () => {
    const { phantom } = mount();
    phantom.scrollLeft = 700;
    act(() => playbackService.setTotalTime(PROJECT_SECONDS + 1));
    expect(phantom.scrollLeft).toBe(0);
  });

  it('is left alone while a finger decides', () => {
    const { phantom } = mount();
    startDrag(phantom);
    scrollTo(phantom, 700);
    act(() => playbackService.setTotalTime(PROJECT_SECONDS + 1));
    expect(phantom.scrollLeft).toBe(700);
    settle();
    expect(playbackService.transportTime).toBe(3.5);
  });

  it('is put right again after a swipe between tracks', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount();
    drag(phantom, { from: [0, 100], to: [2, 70] });
    phantom.scrollLeft = 700;
    act(() => playbackService.setTotalTime(PROJECT_SECONDS + 1));
    expect(phantom.scrollLeft).toBe(0);
  });
});

describe('scrubbing', () => {
  it('pauses, seeks once at rest, and goes on playing', () => {
    const { phantom } = mount({ playing: true });
    frame();
    drag(phantom, { from: [100, 0], to: [70, 0] });
    scrollTo(phantom, 700);
    expect(playbackService.isPlaying).toBe(false);
    const seek = vi.spyOn(playbackService, 'seekTo');
    settle();
    expect(seek).toHaveBeenCalledExactlyOnceWith(3.5);
    expect(playbackService.isPlaying).toBe(true);
  });

  it('pauses for the wheel', () => {
    const { phantom } = mount({ playing: true });
    fireEvent.wheel(phantom, { deltaY: 100 });
    expect(playbackService.isPlaying).toBe(false);
  });

  // The playback loop's own writes cause scroll events, too (mawimbi#472).
  it('does not begin with a scroll event', () => {
    const { phantom } = mount({ playing: true });
    fireEvent.scroll(phantom);
    expect(playbackService.isPlaying).toBe(true);
  });

  it('does not begin under a finger that rests (G4)', () => {
    const { phantom } = mount({ playing: true });
    fireEvent.pointerDown(phantom, { clientX: 0 });
    frame();
    fireEvent.scroll(phantom);
    expect(playbackService.isPlaying).toBe(true);
  });

  // Issue #475.
  it('does not go on playing over a command given meanwhile', () => {
    const { phantom } = mount({ playing: true });
    drag(phantom, { from: [100, 0], to: [70, 0] });
    act(() => {
      playbackService.play();
      playbackService.pause();
    });
    settle();
    expect(playbackService.isPlaying).toBe(false);
  });

  it('is no tap, even if the browser sends a click', () => {
    const { phantom } = mount({ playing: true });
    drag(phantom, { from: [20, 0], to: [0, 0] });
    fireEvent.click(phantom);
    expect(playbackService.isPlaying).toBe(false);
  });

  // The finger can lift before the first scroll event.
  it('ends even if recording starts in the middle of it', () => {
    const { phantom } = mount({ playing: true });
    startDrag(phantom);
    startRecording();
    fireEvent.pointerUp(phantom);
    act(() => {
      recordingService.stopRecording();
    });
    settle();

    act(() => playbackService.play());
    startDrag(phantom);
    expect(playbackService.isPlaying).toBe(false);
  });
});

describe('a pinch (G5)', () => {
  it('is no scrub, and leaves the next finger free to scrub', () => {
    const { phantom } = mount({ playing: true });
    fireEvent.pointerDown(phantom, { clientX: 0, pointerId: 1 });
    fireEvent.pointerDown(phantom, { clientX: 0, pointerId: 2 });
    fireEvent.pointerMove(phantom, { clientX: 30, pointerId: 1 });
    fireEvent.scroll(phantom);
    expect(playbackService.isPlaying).toBe(true);

    fireEvent.pointerUp(phantom, { pointerId: 2 });
    fireEvent.pointerUp(phantom, { pointerId: 1 });
    startDrag(phantom);
    expect(playbackService.isPlaying).toBe(false);
  });

  // The system can take the touch away, as for a call. No touchend follows.
  it('is over after a touchcancel', () => {
    const { phantom } = mount({ playing: true });
    fireEvent.touchStart(phantom, { touches: twoFingers });
    fireEvent.touchCancel(phantom, { touches: [] });
    startDrag(phantom);
    expect(playbackService.isPlaying).toBe(false);
  });

  it('calls off a scrub that its first finger had begun', () => {
    const { phantom } = mount({ playing: true });
    const seek = vi.spyOn(playbackService, 'seekTo');
    startDrag(phantom);
    expect(playbackService.isPlaying).toBe(false);

    fireEvent.touchStart(phantom, { touches: twoFingers });
    fireEvent.pointerMove(phantom, { clientX: 65, clientY: 0 });
    expect(playbackService.isPlaying).toBe(true);
    settle();
    expect(seek).not.toHaveBeenCalled();
  });

  it('leaves later scrubs able to end', () => {
    const { phantom } = mount();
    startDrag(phantom);
    fireEvent.touchStart(phantom, { touches: twoFingers });
    fireEvent.pointerMove(phantom, { clientX: 40, clientY: 0 });
    fireEvent.touchEnd(phantom);
    fireEvent.pointerUp(phantom);
    settle();

    drag(phantom, { from: [100, 0], to: [70, 0] });
    scrollTo(phantom, 3 * PIXELS_PER_SECOND);
    settle();
    expect(playbackService.transportTime).toBe(3);
    fireEvent.click(phantom);
    expect(playbackService.isPlaying).toBe(true);
  });
});

describe('a swipe across time, with a drawer open', () => {
  it.each([
    ['up', 'older', 'track-2', -60, 'track-1'],
    ['down', 'newer', 'track-1', 60, 'track-2'],
  ])('%s goes to the %s track', (_, __, from, distance, to) => {
    setTrackInFocus(from);
    const { phantom } = mount({ playing: true, sheet: 'effects' });
    drag(phantom, { from: [450, 100], to: [452, 100 + distance] });
    fireEvent.click(phantom);
    expect(getTrackInFocus()).toBe(to);
    expect(playbackService.isPlaying).toBe(true);
  });

  it('does nothing left of the beam, not even scrub', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount({ playing: true, sheet: 'effects' });
    drag(phantom, { from: [250, 100], to: [252, 20] });
    fireEvent.click(phantom);
    expect(getTrackInFocus()).toBe('track-1');
    expect(playbackService.isPlaying).toBe(true);
  });

  it('does nothing if the browser takes it away', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount({ sheet: 'effects' });
    fireEvent.pointerDown(phantom, { clientX: 450, clientY: 100 });
    fireEvent.pointerMove(phantom, { clientX: 450, clientY: 20 });
    fireEvent.pointerCancel(phantom);
    expect(getTrackInFocus()).toBe('track-1');
  });

  it('is locked while a take is recorded', () => {
    setTrackInFocus('track-1');
    startRecording();
    const { phantom } = mount({ sheet: 'effects' });
    drag(phantom, { from: [450, 100], to: [450, 20] });
    expect(getTrackInFocus()).toBe('track-1');
  });

  it('along time still scrubs', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount({ playing: true, sheet: 'effects' });
    drag(phantom, { from: [0, 0], to: [20, 2] });
    expect(playbackService.isPlaying).toBe(false);
    expect(getTrackInFocus()).toBe('track-1');
  });

  it('survives the touch of a second finger', () => {
    setTrackInFocus('track-2');
    const { phantom } = mount({ sheet: 'effects' });
    fireEvent.pointerDown(phantom, {
      clientX: 450,
      clientY: 100,
      pointerId: 1,
    });
    fireEvent.pointerMove(phantom, { clientX: 450, clientY: 70, pointerId: 1 });
    fireEvent.pointerDown(phantom, { clientX: 9, clientY: 9, pointerId: 2 });
    fireEvent.pointerMove(phantom, { clientX: 450, clientY: 30, pointerId: 1 });
    fireEvent.pointerUp(phantom, { pointerId: 1 });
    expect(getTrackInFocus()).toBe('track-1');
  });

  it('that goes nowhere is a tap', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount({ sheet: 'effects' });
    drag(phantom, { from: [0, 0], to: [0, 0] });
    fireEvent.click(phantom);
    expect(playbackService.isPlaying).toBe(true);
    expect(getTrackInFocus()).toBe('track-1');
  });
});

describe('right of the beam, with a drawer open', () => {
  it('shows which track is in focus, or the whole mix', () => {
    setTrackInFocus('track-2');
    mount({ sheet: 'edit' });
    expect(screen.getByRole('img', { name: 'track-2' })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Track above'));
    expect(screen.getByRole('img', { name: 'Whole mix' })).toBeInTheDocument();
    expect(screen.getByTitle('Track above')).toBeDisabled();
  });

  it('the buttons change the track, and stop at the last', () => {
    setTrackInFocus('track-2');
    mount({ sheet: 'effects' });
    fireEvent.click(screen.getByTitle('Track below'));
    expect(getTrackInFocus()).toBe('track-1');
    expect(screen.getByTitle('Track below')).toBeDisabled();
  });

  it('with the whole mix, which is at the top, only down goes on', () => {
    resetFocus();
    mount({ sheet: 'effects' });
    expect(screen.getByTitle('Track above')).toBeDisabled();
    fireEvent.click(screen.getByTitle('Track below'));
    // The newest is the first, as in the mixer.
    expect(getTrackInFocus()).toBe('track-2');
    expect(isMixInFocus()).toBe(false);
  });

  it('a swipe that begins on a button changes the track once', () => {
    setTrackInFocus('track-2');
    mount({ sheet: 'effects' });
    const button = screen.getByTitle('Track below');
    drag(button, { from: [450, 60], to: [452, 160] });
    fireEvent.click(button);
    expect(isMixInFocus()).toBe(true);
  });
});

describe('without a drawer', () => {
  it('a swipe across time does nothing, and is no tap', () => {
    setTrackInFocus('track-1');
    const { phantom } = mount({ playing: true });
    drag(phantom, { from: [450, 100], to: [452, 20] });
    fireEvent.click(phantom);
    expect(getTrackInFocus()).toBe('track-1');
    expect(playbackService.isPlaying).toBe(true);
  });

  it('there is nothing to change tracks with', () => {
    mount();
    expect(queryTrackSwitcher()).toBeNull();
  });
});

describe('a drawer', () => {
  it('that closes under a swipe leaves the track', () => {
    setTrackInFocus('track-1');
    const { phantom, closeSheet } = mount({ sheet: 'edit' });
    fireEvent.pointerDown(phantom, { clientX: 450, clientY: 100 });
    fireEvent.pointerMove(phantom, { clientX: 450, clientY: 20 });
    closeSheet();
    fireEvent.pointerUp(phantom);
    expect(getTrackInFocus()).toBe('track-1');
    expect(queryTrackSwitcher()).toBeNull();
  });

  it('lets a finger move the timeline without the browser', () => {
    const { phantom } = mount({ sheet: 'edit' });
    phantom.scrollLeft = 400;
    startDrag(phantom);
    fireEvent.pointerMove(phantom, { clientX: 20, clientY: 0 });
    const threshold = 8;
    expect(phantom.scrollLeft).toBe(400 + 80 - threshold);
  });

  it('that is closed leaves that to the browser', () => {
    const { phantom } = mount();
    phantom.scrollLeft = 400;
    startDrag(phantom);
    fireEvent.pointerMove(phantom, { clientX: 20, clientY: 0 });
    expect(phantom.scrollLeft).toBe(400);
  });
});

describe('the end', () => {
  // Without a length the transport cannot know that it is there, as when the
  // last track is removed while playing.
  it('stops playback', () => {
    mount({ playing: true, totalTime: 0 });
    frame();
    expect(playbackService.isPlaying).toBe(false);
  });

  it('does not stop a take', () => {
    startRecording();
    mount({ playing: true, totalTime: 0 });
    frame();
    expect(playbackService.isPlaying).toBe(true);
    expect(playbackService.transportTime).toBe(1);
  });
});

describe('while recording', () => {
  it.each(['count-in', 'take'])('a tap stops the %s', (phase) => {
    startRecording();
    if (phase === 'count-in') act(() => recordingService.startCountIn());
    const { phantom, onStopRecording } = mount({ playing: true });
    fireEvent.click(phantom);
    expect(onStopRecording).toHaveBeenCalledOnce();
    expect(playbackService.isPlaying).toBe(true);
  });

  it('nothing scrubs', () => {
    startRecording();
    const { phantom } = mount({ playing: true });
    startDrag(phantom);
    fireEvent.wheel(phantom, { deltaY: 100 });
    expect(playbackService.isPlaying).toBe(true);
  });

  it('the timeline waits for the count-in', () => {
    act(() => playbackService.setTransportTime(5));
    startRecording();
    act(() => recordingService.startCountIn());
    mount({ playing: true });
    frame();
    expect(playbackService.transportTime).toBe(5);
  });
});

const twoFingers = [
  { clientX: 30, clientY: 0 },
  { clientX: 70, clientY: 0 },
];

type MountOptions = {
  playing?: boolean;
  totalTime?: number;
  drawerHeight?: number;
  sheet?: FocusSheet;
};

function mount({
  playing = false,
  totalTime = PROJECT_SECONDS,
  drawerHeight = 0,
  sheet = null,
}: MountOptions = {}) {
  act(() => {
    playbackService.setTotalTime(totalTime);
    if (playing) playbackService.play();
  });
  const handle = createRef<StringTimelineHandle>();
  const onStopRecording = vi.fn();
  // jsdom has no layout, so every size is 0 unless it is told.
  const width = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get');
  width.mockReturnValue(VISIBLE_WIDTH + totalTime * PIXELS_PER_SECOND);
  const visible = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get');
  visible.mockReturnValue(VISIBLE_WIDTH);
  const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
  box.mockReturnValue(new DOMRect(0, 0, VISIBLE_WIDTH, VISIBLE_HEIGHT));

  const timeline = (openSheet: FocusSheet) => (
    <StringTimeline
      ref={handle}
      beats={NO_BEATS}
      drawerHeight={drawerHeight}
      onStopRecording={onStopRecording}
      panelHeight={0}
      pixelsPerSecond={PIXELS_PER_SECOND}
      recordingColor={tracks[0].color}
      sheet={openSheet}
      tracks={tracks}
    />
  );
  const { container, rerender } = render(timeline(sheet));
  const phantom = container.querySelector<HTMLElement>('.scrubber__phantom')!;
  const closeSheet = () => rerender(timeline(null));
  return { phantom, handle, onStopRecording, closeSheet };
}

function startRecording() {
  act(() => {
    recordingService.arm();
    recordingService.startRecording();
  });
}

function startDrag(phantom: HTMLElement) {
  fireEvent.pointerDown(phantom, { clientX: 100, clientY: 0 });
  fireEvent.pointerMove(phantom, { clientX: 70, clientY: 0 });
}

type Point = [x: number, y: number];

function drag(phantom: HTMLElement, { from, to }: { from: Point; to: Point }) {
  fireEvent.pointerDown(phantom, { clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(phantom, { clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(phantom);
}

function scrollTo(phantom: HTMLElement, left: number) {
  phantom.scrollLeft = left;
  fireEvent.scroll(phantom);
}

function frame() {
  act(() => vi.advanceTimersByTime(FRAME_MS));
}

function settle() {
  act(() => vi.advanceTimersByTime(PAST_DEBOUNCE_MS));
}

function queryTrackSwitcher(): HTMLElement | null {
  return screen.queryByRole('group', { name: 'Track' });
}
