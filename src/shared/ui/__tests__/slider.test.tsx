import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Slider, type SliderScale } from '../slider';

const message = vi.hoisted(() => vi.fn());
vi.mock('@/shared/message', () => ({ default: () => message }));

const LEFT = 100;
/** The middle of the thumb travels 240 px, 10 for each step. */
const WIDTH = 256;
const MIDDLE = LEFT + WIDTH / 2;
const PX_PER_STEP = 10;
const THUMB_PX = 16;
const SCALE: SliderScale = { min: -12, max: 12, zero: 0, step: 1 };

const handlers = { onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };

const show = (value = 0, reason: string | null = null, scale = SCALE) =>
  render(
    <Slider
      label="Pitch"
      value={value}
      scale={scale}
      format={(value) => `${value} st`}
      reason={reason}
      {...handlers}
    />,
  );
const thumb = () => screen.getByRole('slider', { name: 'Pitch' });
const root = () => thumb().closest('[data-slot=slider]')!;
const VALUE = '[data-slot=slider-value]';
const press = (x: number) =>
  fireEvent.pointerDown(root(), { pointerId: 1, clientX: x, button: 0 });
/** Radix tells it by the element, not by the place. */
const pressThumb = (x: number) =>
  fireEvent.pointerDown(thumb(), { pointerId: 1, clientX: x, button: 0 });
const move = (x: number) =>
  fireEvent.pointerMove(root(), { pointerId: 1, clientX: x });
const release = () => fireEvent.pointerUp(root(), { pointerId: 1 });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(LEFT, 0, WIDTH, 26),
  );
  // jsdom has no layout, and captures no pointer.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(
    THUMB_PX,
  );
  HTMLElement.prototype.hasPointerCapture = () => true;
  HTMLElement.prototype.releasePointerCapture = () => {};
});

describe('Slider', () => {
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
    pressThumb(MIDDLE + 3.4 * PX_PER_STEP + 7);
    release();
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('keeps the thumb where the finger has it', () => {
    show();
    pressThumb(MIDDLE + 7);
    move(MIDDLE + 7 + 2 * PX_PER_STEP);
    expect(handlers.onChange).toHaveBeenLastCalledWith(2);
  });

  it('is filled from its zero, which can be in the middle', () => {
    const { container } = show(-6);
    expect(container.querySelector('[data-slot=slider-range]')).toHaveStyle({
      // The middle of the thumb, which stays within the slider.
      left: 'min(25% + 4px, 50%)',
      right: 'calc(100% - max(25% + 4px, 50%))',
    });
  });

  it('takes the smallest step by an arrow key, up to its end', () => {
    show(11);
    fireEvent.keyDown(thumb(), { key: 'ArrowRight' });
    fireEvent.keyDown(thumb(), { key: 'ArrowDown' });
    expect(handlers.onChange.mock.calls).toEqual([[12], [10]]);
    expect(handlers.onCommit).toHaveBeenCalledTimes(2);
  });

  it('goes to its ends by Home and End, and in bigger steps by Page Up', () => {
    show(0);
    for (const key of ['Home', 'End', 'PageUp']) {
      fireEvent.keyDown(thumb(), { key });
    }
    expect(handlers.onChange.mock.calls).toEqual([[-12], [12], [10]]);
    expect(handlers.onCommit.mock.calls).toEqual([[-12], [12], [10]]);
  });

  it('can have an uneven scale, and says the values of it', () => {
    show(150, null, {
      min: 50,
      max: 200,
      zero: 100,
      step: 5,
      even: {
        min: -10,
        max: 10,
        toEven: (value) => (value - 100) / (value < 100 ? 5 : 10),
        fromEven: (position) => 100 + position * (position < 0 ? 5 : 10),
      },
    });
    expect(thumb()).toHaveAttribute('aria-valuenow', '150');
    expect(thumb()).toHaveAttribute('aria-valuemax', '200');
    fireEvent.keyDown(thumb(), { key: 'ArrowRight' });
    press(LEFT);
    expect(handlers.onChange.mock.calls).toEqual([[160], [50]]);
  });

  it('does not go past its end', () => {
    show(12);
    fireEvent.keyDown(thumb(), { key: 'ArrowRight' });
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('gives up a drag that is interrupted, or that it does not survive', () => {
    const { unmount } = show();
    press(MIDDLE);
    move(MIDDLE + 20);
    fireEvent.pointerCancel(root(), { pointerId: 1 });
    expect(handlers.onCancel).toHaveBeenCalledOnce();
    press(MIDDLE);
    move(MIDDLE + 20);
    unmount();
    expect(handlers.onCancel).toHaveBeenCalledTimes(2);
    expect(handlers.onCommit).not.toHaveBeenCalled();
  });

  it('shows its value above the thumb, but only while it is held', () => {
    const { container } = show(6);
    const tooltip = () => container.querySelector(VALUE);
    expect(tooltip()).toBeNull();
    pressThumb(MIDDLE + 6 * PX_PER_STEP);
    expect(tooltip()).toHaveTextContent('6 st');
    expect(tooltip()).toHaveStyle({ left: `${MIDDLE + 6 * PX_PER_STEP}px` });
    release();
    expect(tooltip()).toBeNull();
    pressThumb(MIDDLE + 6 * PX_PER_STEP);
    fireEvent.pointerCancel(root(), { pointerId: 1 });
    expect(tooltip()).toBeNull();
  });

  it('says why it cannot be used when one drags it, and does nothing', () => {
    const { container } = show(0, 'Hits have no pitch');
    expect(thumb()).toHaveAttribute('aria-disabled', 'true');
    expect(thumb()).toHaveAttribute('aria-valuetext', 'Hits have no pitch');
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
    fireEvent.keyDown(thumb(), { key: 'ArrowUp' });
    expect(message).toHaveBeenCalledTimes(2);
    expect(thumb()).toHaveAttribute('tabindex', '0');
    expect(message).toHaveBeenLastCalledWith(
      'Hits have no pitch',
      expect.objectContaining({ type: 'info', isAtTop: true }),
    );
    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(container.querySelector(VALUE)).toBeNull();
  });
});
