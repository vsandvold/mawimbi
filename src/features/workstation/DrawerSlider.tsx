import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
} from 'react';
import './DrawerSlider.css';

/** Less than this, and it was a tap. */
const DRAG_THRESHOLD_PX = 5;
/** Of the width, what a finger moves from one end to the other. */
const FULL_DRAG_SHARE = 0.9;
/** Of the width, where a tap is one step. In the middle, it does nothing. */
const TAP_SHARE = 0.36;
const ROUNDING = 1e-6;

export type SliderScale = {
  min: number;
  max: number;
  /** Where the filled part begins. */
  zero: number;
  /** To what a drag can come to rest at. */
  snap: (value: number) => number;
  /** Where a value is, from 0 to 1, and back. Even, if it is not said. */
  toShare?: (value: number) => number;
  fromShare?: (share: number) => number;
};

type DrawerSliderProps = {
  label: string;
  value: number;
  scale: SliderScale;
  format: (value: number) => string;
  /** Why it cannot be used, in a few words. They take the place of the value. */
  reason?: string | null;
  /** While it is dragged. `onCommit` or `onCancel` always follows. */
  onChange: (value: number) => void;
  onCommit: () => void;
  /** Something came in between, and all has to be as it was. */
  onCancel: () => void;
  /** A tap at one of the ends, or an arrow key. */
  onStep: (direction: -1 | 1) => void;
};

type Press = { pointerId: number; x: number; share: number; isDrag: boolean };

const ARROW_KEYS: Record<string, -1 | 1> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

/**
 * A slider for a thumb (spec 014, decision 5). It is dragged anywhere on it, and
 * relative to where it is, so touching it changes nothing.
 */
const DrawerSlider = (props: DrawerSliderProps) => {
  const { label, value, scale, format, reason = null } = props;
  const pressRef = useRef<Press | null>(null);
  const onCancelRef = useRef(props.onCancel);
  onCancelRef.current = props.onCancel;

  const cancel = () => {
    const press = pressRef.current;
    pressRef.current = null;
    if (press?.isDrag) onCancelRef.current();
  };
  // The drawer can close under the finger.
  useEffect(() => cancel, []);

  const isLowest = value <= scale.min + ROUNDING;
  const isHighest = value >= scale.max - ROUNDING;
  const step = (direction: -1 | 1) => {
    if (direction === -1 ? !isLowest : !isHighest) props.onStep(direction);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (reason !== null || pressRef.current || event.button !== 0) return;
    const { pointerId, clientX: x } = event;
    event.currentTarget.setPointerCapture(pointerId);
    pressRef.current = {
      pointerId,
      x,
      share: toShare(scale, value),
      isDrag: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    const { clientX } = event;
    if (!press.isDrag) {
      if (Math.abs(clientX - press.x) < DRAG_THRESHOLD_PX) return;
      press.isDrag = true;
      press.x = clientX;
    }
    const full = FULL_DRAG_SHARE * event.currentTarget.clientWidth;
    const share = limit(press.share + (clientX - press.x) / full, 0, 1);
    const next = scale.snap(fromShare(scale, share));
    props.onChange(limit(next, scale.min, scale.max));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    pressRef.current = null;
    if (press.isDrag) {
      props.onCommit();
      return;
    }
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - left) / width;
    if (share < TAP_SHARE) step(-1);
    else if (share > 1 - TAP_SHARE) step(1);
  };

  const handlePointerLost = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === pressRef.current?.pointerId) cancel();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const direction = ARROW_KEYS[event.key];
    if (!direction || reason !== null || pressRef.current) return;
    event.preventDefault();
    step(direction);
  };

  const text = reason ?? format(value);
  const [at, zero] = [value, scale.zero].map((v) => 100 * toShare(scale, v));
  return (
    <div
      className="drawer-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={scale.min}
      aria-valuemax={scale.max}
      aria-valuenow={Math.round(100 * value) / 100}
      aria-valuetext={text}
      aria-disabled={reason !== null}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerLost}
      onLostPointerCapture={handlePointerLost}
      onKeyDown={handleKeyDown}
    >
      {reason === null && (
        <>
          <span
            className="drawer-slider__fill"
            style={{
              left: `${Math.min(at, zero)}%`,
              width: `${Math.abs(at - zero)}%`,
            }}
          />
          <span
            className="drawer-slider__mark"
            style={{ left: `clamp(0px, ${at}% - 1.5px, 100% - 3px)` }}
          />
          <span
            className="drawer-slider__end drawer-slider__end--less"
            data-reached={isLowest}
          >
            −
          </span>
          <span
            className="drawer-slider__end drawer-slider__end--more"
            data-reached={isHighest}
          >
            +
          </span>
        </>
      )}
      <span className="drawer-slider__label">{label}</span>
      <span
        className={
          reason === null ? 'drawer-slider__value' : 'drawer-slider__reason'
        }
      >
        {text}
      </span>
    </div>
  );
};

function toShare({ min, max, toShare }: SliderScale, value: number): number {
  const limited = limit(value, min, max);
  return toShare ? toShare(limited) : (limited - min) / (max - min);
}

function fromShare({ min, max, fromShare }: SliderScale, share: number) {
  return fromShare ? fromShare(share) : min + share * (max - min);
}

function limit(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default DrawerSlider;
