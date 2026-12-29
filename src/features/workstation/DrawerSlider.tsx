import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import useMessage from '../../shared/message';
import './DrawerSlider.css';

/** As wide as in the CSS. Its middle is at the value. */
const THUMB_PX = 16;
/** One message, however many sliders are tried. */
const REASON_KEY = 'slider-reason';
/** A finger that only rests on a slider moves less. */
const DRAG_PX = 6;

export type SliderScale = {
  min: number;
  max: number;
  /** Where the filled part begins. */
  zero: number;
  /** What a drag can come to rest at are multiples of it. */
  step: number;
  /** Where a value is, from 0 to 1, and back. Even, if it is not said. */
  toShare?: (value: number) => number;
  fromShare?: (share: number) => number;
};

type DrawerSliderProps = {
  label: string;
  value: number;
  scale: SliderScale;
  format: (value: number) => string;
  /** Why it cannot be used, in a few words. Said to whoever tries to drag it. */
  reason?: string | null;
  /** At the end of the row. */
  children?: ReactNode;
  /** Every new value on the way. `onCommit` or `onCancel` always follows. */
  onChange: (value: number) => void;
  onCommit: () => void;
  /** Something came in between, and all has to be as it was. */
  onCancel: () => void;
};

type Press = {
  pointerId: number;
  /** From the finger to the middle of the thumb, if it holds that. */
  offsetPx: number;
  asked: number;
  isChanged: boolean;
};

/** Of the slider, on the page. */
type Place = Pick<DOMRect, 'left' | 'top' | 'width'>;

const ARROW_KEYS: Record<string, -1 | 1> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

/**
 * A slider with its name in front of it. It looks and acts like the `Slider` of
 * the mixer: it goes to where it is touched, and an arrow key is the smallest
 * step. Unlike that one, it says when a drag was interrupted, it can begin in
 * the middle, its scale need not be even, and it shows its value while it is
 * dragged.
 */
const DrawerSlider = (props: DrawerSliderProps) => {
  const { label, value, scale, format, reason = null, children } = props;
  const message = useMessage();
  const pressRef = useRef<Press | null>(null);
  /** Where a press on a slider that cannot be used began. */
  const triedAtRef = useRef<number | null>(null);
  const [heldAt, setHeldAt] = useState<Place | null>(null);
  const onCancelRef = useRef(props.onCancel);
  onCancelRef.current = props.onCancel;

  const cancel = () => {
    const press = pressRef.current;
    pressRef.current = null;
    setHeldAt(null);
    if (press?.isChanged) onCancelRef.current();
  };
  // The drawer can close under the finger.
  useEffect(() => cancel, []);

  const ask = (press: Press, next: number) => {
    if (next === press.asked) return;
    press.asked = next;
    press.isChanged = true;
    props.onChange(next);
  };

  const sayReason = (reason: string) =>
    message(reason, { type: 'info', key: REASON_KEY, isAtTop: true });

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (pressRef.current || event.button !== 0) return;
    const { pointerId, clientX, currentTarget } = event;
    currentTarget.setPointerCapture(pointerId);
    if (reason !== null) {
      triedAtRef.current = clientX;
      return;
    }
    const { left, travel } = measureTravel(currentTarget);
    const offsetPx = left + toShare(scale, value) * travel - clientX;
    const isOnThumb = Math.abs(offsetPx) <= THUMB_PX / 2;
    const press: Press = {
      pointerId,
      offsetPx: isOnThumb ? offsetPx : 0,
      asked: value,
      isChanged: false,
    };
    pressRef.current = press;
    setHeldAt(currentTarget.getBoundingClientRect());
    // Holding the thumb changes nothing yet, also not a value between two steps.
    if (!isOnThumb) ask(press, getValueAt(clientX, currentTarget, scale));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const triedAt = triedAtRef.current;
    if (triedAt !== null && Math.abs(event.clientX - triedAt) >= DRAG_PX) {
      triedAtRef.current = null;
      if (reason !== null) sayReason(reason);
    }
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    const x = event.clientX + press.offsetPx;
    ask(press, getValueAt(x, event.currentTarget, scale));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    triedAtRef.current = null;
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    pressRef.current = null;
    setHeldAt(null);
    if (press.isChanged) props.onCommit();
  };

  const handlePointerLost = (event: PointerEvent<HTMLDivElement>) => {
    triedAtRef.current = null;
    if (event.pointerId === pressRef.current?.pointerId) cancel();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const direction = ARROW_KEYS[event.key];
    if (!direction || pressRef.current) return;
    event.preventDefault();
    if (reason !== null) {
      sayReason(reason);
      return;
    }
    const next = toStep(scale, value + direction * scale.step);
    if (next === value) return;
    props.onChange(next);
    props.onCommit();
  };

  const text = reason ?? format(value);
  const [at, zero] = [value, scale.zero].map((v) => toShare(scale, v));
  return (
    <div className="drawer-slider">
      <span className="drawer-slider__label">{label}</span>
      <div
        className="drawer-slider__control"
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
        <span className="drawer-slider__track">
          <span
            className="drawer-slider__range"
            style={{
              left: `${100 * Math.min(at, zero)}%`,
              width: `${100 * Math.abs(at - zero)}%`,
            }}
          />
        </span>
        <span
          className="drawer-slider__thumb"
          style={{ left: `calc(${at} * (100% - ${THUMB_PX}px))` }}
        />
        {heldAt && (
          <span
            className="drawer-slider__tooltip"
            aria-hidden="true"
            style={{
              left: heldAt.left + THUMB_PX / 2 + at * (heldAt.width - THUMB_PX),
              top: heldAt.top,
            }}
          >
            {format(value)}
          </span>
        )}
      </div>
      {children}
    </div>
  );
};

/** Of the middle of the thumb. Measured each time: the row can change. */
function measureTravel(element: HTMLElement) {
  const { left, width } = element.getBoundingClientRect();
  return { left: left + THUMB_PX / 2, travel: width - THUMB_PX };
}

function getValueAt(x: number, element: HTMLElement, scale: SliderScale) {
  const { left, travel } = measureTravel(element);
  const share = limit((x - left) / travel, 0, 1);
  return toStep(scale, fromShare(scale, share));
}

/** The step next to a value, within the scale. */
export function toStep({ min, max, step }: SliderScale, value: number): number {
  return limit(Math.round(value / step) * step, min, max);
}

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
