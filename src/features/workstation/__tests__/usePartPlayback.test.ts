import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AudioService from '../../audio/AudioService';
import { isLoopOn, resetLoop, toggleLoop } from '../../selection/loopMode';
import { usePlayToggle } from '../../selection/usePlayToggle';
import {
  getLoopOnBeat,
  useListening,
  usePartPlayback,
} from '../usePartPlayback';

// How it sounds, and what stays selected, is in `e2e/play-part.spec.ts`.

const { playbackService: playback } = AudioService.getInstance();
const PART = { start: 4, end: 8 };
const REST = 7.96;
const onKeep = vi.fn();

type Props = { span: typeof PART | null; isWhole: boolean };

function renderPart(initialProps: Props = { span: PART, isWhole: false }) {
  return renderHook(
    ({ span, isWhole }: Props) => {
      const onGoTo = (time: number) => playback.seekTo(time);
      const listening = useListening(onGoTo);
      usePartPlayback({
        listening,
        span,
        isWhole,
        rest: REST,
        onKeep,
        onGoTo,
      });
      return usePlayToggle();
    },
    { initialProps },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  playback.setTotalTime(60);
  playback.seekTo(6);
});

afterEach(() => {
  vi.useRealTimers();
  playback.pause();
  playback.reset();
  resetLoop();
});

const advanceTo = (time: number) =>
  act(() => {
    playback.setEngineTime(time);
    vi.advanceTimersByTime(100);
  });

describe('Play with a part selected', () => {
  it('begins at its start, and stops at its end', () => {
    const { result } = renderPart();
    act(() => result.current());
    expect(playback.isPlaying).toBe(true);
    expect(playback.getEngineTime()).toBe(PART.start);

    advanceTo(7.5);
    expect(playback.isPlaying).toBe(true);
    advanceTo(8.01);
    expect(playback.isPlaying).toBe(false);
    expect(playback.getEngineTime()).toBe(REST);
  });

  it('pauses where it is, and begins again', () => {
    const { result } = renderPart();
    act(() => result.current());
    advanceTo(6.5);
    act(() => result.current());
    expect(playback.isPlaying).toBe(false);
    expect(playback.getEngineTime()).toBe(6.5);
    act(() => result.current());
    expect(playback.getEngineTime()).toBe(PART.start);
  });

  it('goes on from the beam with everything selected, or nothing', () => {
    const { result, rerender } = renderPart({ span: PART, isWhole: true });
    act(() => result.current());
    expect(playback.isPlaying).toBe(true);
    expect(playback.getEngineTime()).toBe(6);
    act(() => result.current());
    rerender({ span: null, isWhole: false });
    act(() => result.current());
    expect(playback.getEngineTime()).toBe(6);
  });

  it('is still the selected one after a pause', () => {
    const { result } = renderPart();
    act(() => result.current());
    advanceTo(6.5);
    act(() => result.current());
    expect(onKeep).toHaveBeenLastCalledWith(6.5);
  });

  // The selection follows the transport, which is ahead of what is heard.
  it('leaves it to the beam what a pause of the song selects', () => {
    playback.play();
    const { result } = renderPart();
    act(() => result.current());
    expect(playback.isPlaying).toBe(false);
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('plays on when the drawer closes', () => {
    const { result, unmount } = renderPart();
    act(() => result.current());
    unmount();
    expect(playback.isPlaying).toBe(true);
    advanceTo(9);
    expect(playback.isPlaying).toBe(true);
  });
});

describe('with the loop on', () => {
  it('repeats the part, and what is selected instead', () => {
    toggleLoop();
    const setLoop = vi.spyOn(playback, 'setLoop');
    const { result, rerender } = renderPart();
    act(() => result.current());
    expect(playback.getEngineTime()).toBe(PART.start);
    expect(setLoop).toHaveBeenLastCalledWith(PART);
    rerender({ span: { start: 4, end: 6 }, isWhole: false });
    expect(setLoop).toHaveBeenLastCalledWith({ start: 4, end: 6 });

    act(() => result.current());
    expect(playback.isPlaying).toBe(false);
    expect(playback.isLooping).toBe(false);
  });

  it('takes effect while playing, and ends at the end of the part', () => {
    const { result } = renderPart();
    act(() => result.current());
    act(() => toggleLoop());
    expect(playback.isLooping).toBe(true);
    advanceTo(7);
    act(() => toggleLoop());
    expect(isLoopOn()).toBe(false);
    expect(playback.isLooping).toBe(false);
    expect(playback.isPlaying).toBe(true);
    advanceTo(8.01);
    expect(playback.isPlaying).toBe(false);
  });

  it('plays on without it when the drawer closes', () => {
    toggleLoop();
    const { result, unmount } = renderPart();
    act(() => result.current());
    unmount();
    expect(playback.isLooping).toBe(false);
    expect(playback.isPlaying).toBe(true);
  });
});

describe('getLoopOnBeat', () => {
  const beats = Array.from({ length: 33 }, (_, i) => i / 2);
  const span = (start: number, end: number) => ({ start, end });

  it('takes the pause after a phrase along, up to a bar', () => {
    expect(getLoopOnBeat(span(4, 5.5), beats, 4, 8)).toEqual(span(4, 6));
    expect(getLoopOnBeat(span(4, 6.1), beats, 4, 8)).toEqual(span(4, 6));
  });

  it('ends where the next one begins', () => {
    expect(getLoopOnBeat(span(4, 6.4), beats, 4, 7.02)).toEqual(span(4, 7));
    expect(getLoopOnBeat(span(4, 6.4), beats, 4, 5)).toEqual(span(4, 6.5));
  });

  it('is a beat at least', () => {
    expect(getLoopOnBeat(span(4.25, 4.3), beats, 1, null)).toEqual(
      span(4.25, 4.75),
    );
  });
});
