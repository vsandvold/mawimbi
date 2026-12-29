import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DrawerSlider from '../DrawerSlider';

const WIDTH = 200;
const SCALE = { min: -12, max: 12, zero: 0, snap: Math.round };
/** 0.9 of the width is the whole scale. */
const PX_PER_STEP = (0.9 * WIDTH) / 24;

const handlers = {
  onChange: vi.fn(),
  onCommit: vi.fn(),
  onCancel: vi.fn(),
  onStep: vi.fn(),
};

const show = (value = 0, reason: string | null = null) =>
  render(
    <DrawerSlider
      label="Pitch"
      value={value}
      scale={SCALE}
      format={String}
      reason={reason}
      {...handlers}
    />,
  );
const slider = () => screen.getByRole('slider', { name: 'Pitch' });
const press = (x: number) =>
  fireEvent.pointerDown(slider(), { pointerId: 1, clientX: x, button: 0 });
const move = (x: number) =>
  fireEvent.pointerMove(slider(), { pointerId: 1, clientX: x });
const release = (x: number) =>
  fireEvent.pointerUp(slider(), { pointerId: 1, clientX: x });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, WIDTH, 50),
  );
});

describe('DrawerSlider', () => {
  it('is dragged from the value it has, wherever it is touched', () => {
    show(3);
    press(20);
    move(26);
    move(26 + 2 * PX_PER_STEP);
    expect(handlers.onChange).toHaveBeenLastCalledWith(5);
    release(26 + 2 * PX_PER_STEP);
    expect(handlers.onCommit).toHaveBeenCalledOnce();
    expect(handlers.onStep).not.toHaveBeenCalled();
  });

  it('takes a step by a tap at an end, and none in the middle', () => {
    show();
    for (const x of [10, 190, 100]) {
      press(x);
      release(x);
    }
    expect(handlers.onStep.mock.calls).toEqual([[-1], [1]]);
    expect(handlers.onChange).not.toHaveBeenCalled();
  });

  it('takes a step by an arrow key', () => {
    show();
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.keyDown(slider(), { key: 'ArrowDown' });
    expect(handlers.onStep.mock.calls).toEqual([[1], [-1]]);
  });

  it('does not go past its end', () => {
    show(12);
    press(190);
    release(190);
    expect(handlers.onStep).not.toHaveBeenCalled();
  });

  it('gives up a drag that is interrupted, or that it does not survive', () => {
    const { unmount } = show();
    press(100);
    move(120);
    fireEvent.pointerCancel(slider(), { pointerId: 1 });
    expect(handlers.onCancel).toHaveBeenCalledOnce();
    press(100);
    move(120);
    unmount();
    expect(handlers.onCancel).toHaveBeenCalledTimes(2);
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('says why it cannot be used, and then does nothing', () => {
    show(0, 'Hits have no pitch');
    expect(slider()).toHaveTextContent('Hits have no pitch');
    expect(slider()).toHaveAttribute('aria-disabled', 'true');
    press(10);
    release(10);
    fireEvent.keyDown(slider(), { key: 'ArrowUp' });
    expect(handlers.onStep).not.toHaveBeenCalled();
  });
});
