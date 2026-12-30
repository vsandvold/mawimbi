import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Slider as SliderPrimitive } from 'radix-ui';

import useMessage from '@/shared/message';
import { cn } from '@/shared/utils';

const THUMB_PX = 20;
/** One message, however many sliders are tried. */
const REASON_KEY = 'slider-reason';
/** A finger that only rests on a slider moves less. */
const DRAG_PX = 6;
const SLIDER_KEYS = /^(Arrow|Page|Home$|End$)/;

export type SliderScale = {
  min: number;
  max: number;
  /** Where the filled part begins. */
  zero: number;
  step: number;
  /** For an uneven scale: the even one that the slider uses, in whole steps. */
  even?: {
    min: number;
    max: number;
    toEven: (value: number) => number;
    fromEven: (position: number) => number;
  };
};

type SliderProps = {
  /** For those who cannot see what it is for. */
  label: string;
  value: number;
  scale: SliderScale;
  format: (value: number) => string;
  /** Why it cannot be used, in a few words. Said to whoever tries to drag it. */
  reason?: string | null;
  className?: string;
  /** Every new value on the way. `onCommit` or `onCancel` always follows. */
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  /** Something came in between, and all has to be as it was before the drag. */
  onCancel: (before: number) => void;
};

type Press = {
  pointerId: number;
  before: number;
  /** The last value on the way, if there was one. */
  asked: number | null;
};

/** Of the slider, on the page. */
type Place = Pick<DOMRect, 'left' | 'top' | 'width'>;

/**
 * The slider of Radix, which does the dragging, the keys and the focus. What it
 * has no part for is added around it: the value above the thumb, the end of a
 * drag that was interrupted, and why it cannot be used.
 */
function Slider(props: SliderProps) {
  const { label, value, scale, format, reason = null, className } = props;
  const message = useMessage();
  const pressRef = useRef<Press | null>(null);
  /** Where a press on a slider that cannot be used began. */
  const triedAtRef = useRef<number | null>(null);
  const [heldAt, setHeldAt] = useState<Place | null>(null);
  const onCancelRef = useRef(props.onCancel);
  onCancelRef.current = props.onCancel;

  const isOff = reason !== null;
  const { toEven, fromEven, ...ends } = scale.even ?? {
    toEven: keep,
    fromEven: keep,
    min: scale.min,
    max: scale.max,
  };
  const position = limit(toEven(value), ends);

  const endPress = () => {
    const press = pressRef.current;
    pressRef.current = null;
    triedAtRef.current = null;
    setHeldAt(null);
    return press;
  };

  const cancel = () => {
    const press = endPress();
    if (press && press.asked !== null) onCancelRef.current(press.before);
  };
  // The panel can close under the finger.
  // It reads only refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => cancel, []);

  const sayReason = () => {
    if (isOff) {
      message(reason, { type: 'info', key: REASON_KEY });
    }
  };

  const handleValueChange = ([next]: number[]) => {
    const asked = fromEven(next);
    props.onChange(asked);
    // A key changes it without a press, and is an edit of its own.
    if (pressRef.current) pressRef.current.asked = asked;
    else props.onCommit(asked);
  };

  // Radix leaves out its own part after `preventDefault`.
  const handlePointerDown = (event: PointerEvent) => {
    if (pressRef.current || event.button !== 0) {
      event.preventDefault();
      return;
    }
    if (isOff) {
      triedAtRef.current = event.clientX;
      return;
    }
    pressRef.current = {
      pointerId: event.pointerId,
      before: value,
      asked: null,
    };
    setHeldAt(event.currentTarget.getBoundingClientRect());
  };

  const handlePointerMove = (event: PointerEvent) => {
    const triedAt = triedAtRef.current;
    if (triedAt === null || Math.abs(event.clientX - triedAt) < DRAG_PX) return;
    triedAtRef.current = null;
    sayReason();
  };

  // Not `onValueCommit`, which is silent when a drag ends where it began, and
  // is not told from an interrupted drag.
  const handlePointerUp = (event: PointerEvent) => {
    if (!isHeldBy(event)) return;
    const press = endPress();
    if (press && press.asked !== null) props.onCommit(press.asked);
  };

  const handlePointerLost = (event: PointerEvent) => {
    if (isHeldBy(event)) cancel();
  };

  const isHeldBy = ({ pointerId }: PointerEvent) =>
    !pressRef.current || pressRef.current.pointerId === pointerId;

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!SLIDER_KEYS.test(event.key)) return;
    if (pressRef.current) event.preventDefault();
    sayReason();
  };

  const share = (position - ends.min) / (ends.max - ends.min);
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={[position]}
      min={ends.min}
      max={ends.max}
      step={scale.even ? 1 : scale.step}
      disabled={isOff}
      // The thumb stays exactly where the finger is.
      thumbAlignment="edge"
      onValueChange={handleValueChange}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerLost}
      onLostPointerCapture={handlePointerLost}
      onKeyDown={handleKeyDown}
      className={cn(
        'relative flex w-full cursor-pointer touch-none items-center select-none data-[disabled]:cursor-default',
        className,
      )}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-rail data-[disabled]:opacity-35"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          origin={toEven(scale.zero)}
          className="absolute h-full bg-primary"
        />
      </SliderPrimitive.Track>
      {/* The name and the value belong here: this is the one with the role. */}
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        aria-label={label}
        aria-valuemin={scale.min}
        aria-valuemax={scale.max}
        aria-valuenow={Math.round(100 * value) / 100}
        aria-valuetext={reason ?? format(value)}
        aria-disabled={isOff}
        // Also when it is disabled, so that one gets to know why.
        tabIndex={0}
        className="block size-5 shrink-0 rounded-full border border-primary bg-(--thumb) shadow-sm ring-ring/50 transition-[color,box-shadow] focus-visible:ring-4 focus-visible:outline-hidden data-[disabled]:opacity-35 not-data-[disabled]:hover:ring-4"
      />
      {heldAt &&
        // On the page and not in the slider, because a panel cuts off what is
        // above it. Being moved by a transform, it would also be what `fixed`
        // is measured from.
        createPortal(
          <span
            data-slot="slider-value"
            aria-hidden="true"
            className="pointer-events-none fixed z-10 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-md bg-foreground px-2 py-0.5 text-[13px] whitespace-nowrap text-background tabular-nums"
            style={{
              left:
                heldAt.left + THUMB_PX / 2 + share * (heldAt.width - THUMB_PX),
              top: heldAt.top,
            }}
          >
            {format(value)}
          </span>,
          document.body,
        )}
    </SliderPrimitive.Root>
  );
}

function keep(value: number): number {
  return value;
}

function limit(value: number, { min, max }: { min: number; max: number }) {
  return Math.min(max, Math.max(min, value));
}

export { Slider };
