import classNames from 'classnames';
import { type CSSProperties, forwardRef, type PropsWithChildren } from 'react';
import './PhantomScroller.css';

type PhantomScrollerProps = PropsWithChildren<{
  /** Size of the scrollable content along time. */
  spacerStyle: CSSProperties;
  style?: CSSProperties;
  /** The browser leaves every touch to the handlers. */
  isDragged: boolean;
  onClick: () => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerEnd: (e: React.PointerEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onScroll: () => void;
  onWheel: (e: React.WheelEvent) => void;
}>;

/**
 * Invisible scroll overlay that captures all scroll interactions.
 *
 * It lies on top of the picture, which never moves, and brings the browser's
 * own scroll physics (wheel, touch, momentum) along time. A spacer sets how
 * far it goes. Whoever draws only reads the time from it.
 */
const PhantomScroller = forwardRef<HTMLDivElement, PhantomScrollerProps>(
  (
    {
      spacerStyle,
      style,
      isDragged,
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
          'scrubber__phantom--dragged': isDragged,
        })}
        style={style}
        onClick={onClick}
        onContextMenu={isDragged ? preventDefault : undefined}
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

/** A finger that holds something must not open a menu. */
const preventDefault = (event: React.MouseEvent) => event.preventDefault();

PhantomScroller.displayName = 'PhantomScroller';

export default PhantomScroller;
