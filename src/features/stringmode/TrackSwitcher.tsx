import classNames from 'classnames';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { type CSSProperties, type RefObject } from 'react';
import { type Track } from '../tracks/types';
import {
  type FocusStop,
  type TrackStep,
  WHOLE_MIX,
} from '../selection/trackInFocus';
import { trackHue } from './trackLook';

type PointerHandler = (event: React.PointerEvent) => void;

type TrackSwitcherProps = {
  tracks: Track[];
  /** What one can go to, from the bottom to the top. */
  stops: readonly FocusStop[];
  stopInFocus: FocusStop | null;
  onStep: (step: TrackStep) => void;
  /** A swipe that begins on an arrow is a swipe as well. */
  onPointerDown: PointerHandler;
  onPointerMove: PointerHandler;
  onPointerEnd: PointerHandler;
  isClaimedRef: RefObject<boolean>;
  style?: CSSProperties;
};

/**
 * Right of the beam, while a drawer is open: which track is in focus, and a
 * way to the others (spec 014, goal 6). The newest is on top, as in the mixer,
 * and the whole mix, where it is a stop, below all of them.
 */
const TrackSwitcher = ({
  tracks,
  stops,
  stopInFocus,
  onStep,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  isClaimedRef,
  style,
}: TrackSwitcherProps) => {
  const index = stopInFocus === null ? -1 : stops.indexOf(stopInFocus);
  const step = (direction: TrackStep) => () => {
    if (!isClaimedRef.current) onStep(direction);
  };
  return (
    <div
      className="track-switcher"
      role="group"
      aria-label="Track"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <button
        type="button"
        className="track-switcher__arrow"
        title="Track above"
        disabled={index >= stops.length - 1}
        onClick={step('next')}
      >
        <ChevronUp />
      </button>
      <div className="track-switcher__dots" aria-hidden="true">
        {[...tracks].reverse().map(({ trackId, color }) => (
          <span
            key={trackId}
            className={classNames('track-switcher__dot', {
              'track-switcher__dot--current': trackId === stopInFocus,
            })}
            data-dot-of={trackId}
            style={{ background: `oklch(0.8 0.17 ${trackHue(color)})` }}
          />
        ))}
        {stops.includes(WHOLE_MIX) && (
          <span
            className={classNames(
              'track-switcher__dot track-switcher__dot--mix',
              { 'track-switcher__dot--current': stopInFocus === WHOLE_MIX },
            )}
            data-dot-of="mix"
          />
        )}
      </div>
      <button
        type="button"
        className="track-switcher__arrow"
        title="Track below"
        disabled={index <= 0}
        onClick={step('previous')}
      >
        <ChevronDown />
      </button>
    </div>
  );
};

export default TrackSwitcher;
