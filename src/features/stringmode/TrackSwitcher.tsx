import classNames from 'classnames';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { type CSSProperties, type RefObject } from 'react';
import { type Track, type TrackId } from '../tracks/types';
import { type TrackStep } from '../workstation/trackInFocus';
import { trackHue } from './trackLook';

type PointerHandler = (event: React.PointerEvent) => void;

type TrackSwitcherProps = {
  tracks: Track[];
  trackInFocus: TrackId | null;
  onStep: (step: TrackStep) => void;
  /** A swipe that begins on an arrow is a swipe as well. */
  onPointerDown: PointerHandler;
  onPointerMove: PointerHandler;
  onPointerEnd: PointerHandler;
  isSwipingRef: RefObject<boolean>;
  style?: CSSProperties;
};

/**
 * Right of the beam: which track is in focus, and a way to the others (spec
 * 013, N6). The newest is on top, as in the mixer.
 */
const TrackSwitcher = ({
  tracks,
  trackInFocus,
  onStep,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  isSwipingRef,
  style,
}: TrackSwitcherProps) => {
  const index = tracks.findIndex(({ trackId }) => trackId === trackInFocus);
  const step = (direction: TrackStep) => () => {
    if (!isSwipingRef.current) onStep(direction);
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
        disabled={index >= tracks.length - 1}
        onClick={step('next')}
      >
        <ChevronUp />
      </button>
      <div className="track-switcher__dots">
        {[...tracks].reverse().map(({ trackId, color, fileName }) => (
          <span
            key={trackId}
            className={classNames('track-switcher__dot', {
              'track-switcher__dot--current': trackId === trackInFocus,
            })}
            data-track-id={trackId}
            title={fileName}
            style={{ background: `oklch(0.8 0.17 ${trackHue(color)})` }}
          />
        ))}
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
