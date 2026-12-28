import { describe, expect, it } from 'vitest';
import { createHorizontalScroller } from '../horizontalScroller';

const PIXELS_PER_SECOND = 200;
const SECONDS = 10;

function mount(seconds = SECONDS, pixelsPerSecond = PIXELS_PER_SECOND) {
  const element = document.createElement('div');
  const clientWidth = 400;
  const scrollWidth = Math.round(clientWidth + seconds * pixelsPerSecond);
  Object.defineProperties(element, {
    clientWidth: { value: clientWidth },
    scrollWidth: { value: scrollWidth },
  });
  return { element, scroller: createHorizontalScroller({ current: element }) };
}
const wheel = (init: Partial<React.WheelEvent>) =>
  ({ deltaX: 0, deltaY: 0, deltaMode: 0, ...init }) as React.WheelEvent;

describe('horizontal scroller', () => {
  it('puts later times further right, and reads them back', () => {
    const { element, scroller } = mount();
    scroller.moveTo(3, PIXELS_PER_SECOND);
    expect(element.scrollLeft).toBe(600);
    expect(scroller.readTime(PIXELS_PER_SECOND)).toBe(3);
  });

  it('stays within the project while the browser bounces', () => {
    const { element, scroller } = mount();
    element.scrollLeft = -40;
    expect(scroller.readTime(PIXELS_PER_SECOND)).toBe(0);
    element.scrollLeft = 99_999;
    expect(scroller.readTime(PIXELS_PER_SECOND)).toBe(SECONDS);
  });

  it('is at the end at the end', () => {
    const { scroller } = mount();
    scroller.moveTo(SECONDS - 0.1, PIXELS_PER_SECOND);
    expect(scroller.isAtEnd()).toBe(false);
    scroller.moveTo(SECONDS + 0.01, PIXELS_PER_SECOND);
    expect(scroller.isAtEnd()).toBe(true);
  });

  it('does not cut off the last seconds with a whole song in view', () => {
    const [seconds, pixelsPerSecond] = [600.8, 0.5];
    const { scroller } = mount(seconds, pixelsPerSecond);
    scroller.moveTo(seconds - 0.1, pixelsPerSecond);
    expect(scroller.isAtEnd()).toBe(false);
  });

  it('goes later when the wheel turns up, as on the runway', () => {
    const { element, scroller } = mount();
    scroller.moveTo(3, PIXELS_PER_SECOND);
    scroller.handleWheel?.(wheel({ deltaY: -100 }));
    expect(element.scrollLeft).toBe(700);
  });

  it('leaves sideways movement to the browser', () => {
    const { element, scroller } = mount();
    scroller.moveTo(3, PIXELS_PER_SECOND);
    scroller.handleWheel?.(wheel({ deltaX: 50, deltaY: 10 }));
    expect(element.scrollLeft).toBe(600);
  });

  it('knows no time without a mounted element', () => {
    const scroller = createHorizontalScroller({ current: null });
    expect(scroller.readTime(PIXELS_PER_SECOND)).toBeNull();
    expect(scroller.isAtEnd()).toBe(false);
  });
});
