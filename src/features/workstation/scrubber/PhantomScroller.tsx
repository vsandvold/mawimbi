import classNames from 'classnames';
import { type CSSProperties, forwardRef, type PropsWithChildren } from 'react';
import './PhantomScroller.css';

type PhantomScrollerProps = PropsWithChildren<{
  /** Size of the scrollable content along time. */
  spacerStyle: CSSProperties;
  /** Which way time runs: up the runway, or sideways in String mode. */
  orientation?: 'vertical' | 'horizontal';
  style?: CSSProperties;
  onClick: () => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerEnd: () => void;
  onTouchMove?: (e: React.TouchEvent) => void;
  onTouchEnd?: () => void;
  onScroll: () => void;
  onWheel: (e: React.WheelEvent) => void;
}>;

/**
 * Invisible scroll overlay that captures all scroll interactions.
 *
 * The phantom scroller sits on top of the 3D-transformed timeline,
 * providing a full untransformed rectangle for native scroll physics
 * (wheel, touch, momentum). A spacer div sets the scrollable size to match
 * the timeline content. The runway syncs its scroll position to the visual
 * content via a translateY wrapper inside the tilt container; String mode
 * only reads the time from it.
 *
 * This eliminates the trapezoidal hit-test area that the tilted scroll
 * container had, enabling reliable touch scrolling on mobile.
 */
const PhantomScroller = forwardRef<HTMLDivElement, PhantomScrollerProps>(
  (
    {
      spacerStyle,
      orientation = 'vertical',
      style,
      onClick,
      onPointerDown,
      onPointerMove,
      onPointerEnd,
      onTouchMove,
      onTouchEnd,
      onScroll,
      onWheel,
    },
    ref,
  ) => {
    return (
      <div
        ref={ref}
        className={classNames('scrubber__phantom', {
          'scrubber__phantom--horizontal': orientation === 'horizontal',
        })}
        style={style}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onScroll={onScroll}
        onWheel={onWheel}
      >
        <div style={spacerStyle} />
      </div>
    );
  },
);

PhantomScroller.displayName = 'PhantomScroller';

export default PhantomScroller;
