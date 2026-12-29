import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTimelineGesture } from '../useTimelineGesture';

const HOLD_MS = 330;

const hold = { onLift: vi.fn(), onDrag: vi.fn(), onLetGo: vi.fn() };
const touch = (type: string) =>
  ({
    type,
    pointerId: 1,
    clientX: 20,
    clientY: 20,
    timeStamp: 0,
  }) as unknown as React.PointerEvent;

let now = 0;
/** The page is busy for that long. Then its timers go before what a finger did. */
function block(ms: number) {
  now += ms;
  vi.advanceTimersByTime(HOLD_MS);
}

function putDown() {
  const stage = document.createElement('div');
  stage.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
  const { result } = renderHook(() =>
    useTimelineGesture({
      stageRef: { current: stage },
      beam: 0.75,
      sheet: 'edit',
      isLocked: () => false,
      onFollowTrack: vi.fn(),
      onReleaseTrack: vi.fn(),
      hold,
    }),
  );
  result.current.handlePointerDown(touch('pointerdown'));
  return result.current;
}

beforeEach(() => {
  now = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('lifts the selection when a finger rests', () => {
  const { isClaimedRef } = putDown();
  block(HOLD_MS);
  expect(hold.onLift).toHaveBeenCalledOnce();
  expect(isClaimedRef.current).toBe(true);
});

it('takes a quick tap for one, also when the page was too busy to see it', () => {
  const { isClaimedRef, handlePointerEnd } = putDown();
  block(1500);
  handlePointerEnd(touch('pointerup'));
  vi.runAllTimers();
  expect(hold.onLift).not.toHaveBeenCalled();
  expect(isClaimedRef.current).toBe(false);
});

it('still lifts it when the finger rests on a busy page', () => {
  putDown();
  block(1500);
  vi.runAllTimers();
  expect(hold.onLift).toHaveBeenCalledOnce();
});
