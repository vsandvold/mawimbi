import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DrawerSlider, { type SliderScale } from '../DrawerSlider';

const message = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/message', () => ({ default: () => message }));

const LEFT = 100;
/** The middle of the thumb travels 240 px, 10 for each step. */
const WIDTH = 256;
const MIDDLE = LEFT + WIDTH / 2;
const PX_PER_STEP = 10;
const SCALE: SliderScale = { min: -12, max: 12, zero: 0, step: 1 };

const handlers = { onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };

const show = (value = 0, reason: string | null = null, scale = SCALE) =>
  render(
    <DrawerSlider
      label="Pitch"
      value={value}
      scale={scale}
      format={(value) => `${value} st`}
      reason={reason}
      {...handlers}
    />,
  );
const slider = () => screen.getByRole('slider', { name: 'Pitch' });
const press = (x: number) =>
  fireEvent.pointerDown(slider(), { pointerId: 1, clientX: x, button: 0 });
const move = (x: number) =>
  fireEvent.pointerMove(slider(), { pointerId: 1, clientX: x });
const release = () => fireEvent.pointerUp(slider(), { pointerId: 1 });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(LEFT, 0, WIDTH, 26),
  );
});

describe('DrawerSlider', () => {
  it('goes to where it is touched, and follows the finger', () => {
    show();
    press(MIDDLE + 5 * PX_PER_STEP);
    expect(handlers.onChange).toHaveBeenLastCalledWith(5);
    move(MIDDLE - 3 * PX_PER_STEP);
    expect(handlers.onChange).toHaveBeenLastCalledWith(-3);
    move(0);
    expect(handlers.onChange).toHaveBeenLastCalledWith(-12);
    expect(handlers.onCommit).not.toHaveBeenCalled();
    release();
    expect(handlers.onCommit).toHaveBeenCalledOnce();
  });

  it('changes nothing when only its thumb is held, wherever on it', () => {
    show(3.4);
    press(MIDDLE + 3.4 * PX_PER_STEP + 7);
    release();
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('keeps the thumb where the finger has it', () => {
    show();
    press(MIDDLE + 7);
    move(MIDDLE + 7 + 2 * PX_PER_STEP);
    expect(handlers.onChange).toHaveBeenLastCalledWith(2);
  });

  it('is filled from its zero, which can be in the middle', () => {
    const { container } = show(-6);
    expect(container.querySelector('.drawer-slider__range')).toHaveStyle({
      left: '25%',
      width: '25%',
    });
  });

  it('takes the smallest step by an arrow key, up to its end', () => {
    show(11);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.keyDown(slider(), { key: 'ArrowDown' });
    expect(handlers.onChange.mock.calls).toEqual([[12], [10]]);
    expect(handlers.onCommit).toHaveBeenCalledTimes(2);
  });

  it('does not go past its end', () => {
    show(12);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('gives up a drag that is interrupted, or that it does not survive', () => {
    const { unmount } = show();
    press(MIDDLE);
    move(MIDDLE + 20);
    fireEvent.pointerCancel(slider(), { pointerId: 1 });
    expect(handlers.onCancel).toHaveBeenCalledOnce();
    press(MIDDLE);
    move(MIDDLE + 20);
    unmount();
    expect(handlers.onCancel).toHaveBeenCalledTimes(2);
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('shows its value above the thumb, but only while it is held', () => {
    const { container } = show(6);
    const tooltip = () => container.querySelector('.drawer-slider__tooltip');
    expect(tooltip()).toBeNull();
    press(MIDDLE + 6 * PX_PER_STEP);
    expect(tooltip()).toHaveTextContent('6 st');
    expect(tooltip()).toHaveStyle({ left: `${MIDDLE + 6 * PX_PER_STEP}px` });
    release();
    expect(tooltip()).toBeNull();
    press(MIDDLE + 6 * PX_PER_STEP);
    fireEvent.pointerCancel(slider(), { pointerId: 1 });
    expect(tooltip()).toBeNull();
  });

  it('says why it cannot be used when one drags it, and does nothing', () => {
    const { container } = show(0, 'Hits have no pitch');
    expect(slider()).toHaveAttribute('aria-disabled', 'true');
    expect(slider()).toHaveAttribute('aria-valuetext', 'Hits have no pitch');
    expect(container).not.toHaveTextContent('Hits have no pitch');
    press(LEFT);
    move(LEFT + 2);
    release();
    move(LEFT + 50);
    expect(message).not.toHaveBeenCalled();
    press(LEFT);
    move(LEFT + 20);
    move(LEFT + 40);
    release();
    expect(message).toHaveBeenCalledOnce();
    fireEvent.keyDown(slider(), { key: 'ArrowUp' });
    expect(message).toHaveBeenCalledTimes(2);
    expect(message).toHaveBeenLastCalledWith(
      'Hits have no pitch',
      expect.objectContaining({ type: 'info', isAtTop: true }),
    );
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(container.querySelector('.drawer-slider__tooltip')).toBeNull();
  });
});
