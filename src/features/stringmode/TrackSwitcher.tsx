import { AudioLines, ChevronDown, ChevronUp } from 'lucide-react';
import { type CSSProperties, type RefObject } from 'react';
import { Button } from '../../shared/ui/button';
import { getInstrumentIcon } from '../classification/instrumentIcons';
import { getTrackName } from '../classification/trackName';
import {
  type FocusStop,
  type TrackStep,
  WHOLE_MIX,
} from '../selection/trackInFocus';
import { type Track } from '../tracks/types';
import { STRING_MODE } from './flowParams';
import { trackHue } from './trackLook';

type PointerHandler = (event: React.PointerEvent) => void;

type TrackSwitcherProps = {
  tracks: Track[];
  /** What one can go to, from the top to the bottom. */
  stops: readonly FocusStop[];
  stopInFocus: FocusStop;
  onStep: (step: TrackStep) => void;
  /** A swipe that begins on a button is a swipe as well. */
  onPointerDown: PointerHandler;
  onPointerMove: PointerHandler;
  onPointerEnd: PointerHandler;
  isClaimedRef: RefObject<boolean>;
  style?: CSSProperties;
};

/**
 * Right of the beam, while a drawer is open: the icon of the track in focus,
 * between two buttons that go to the others (spec 014, goal 6). Everywhere else
 * touches go through to the timeline, where a swipe does the same. As when one
 * scrolls, a finger that moves up brings what is below, so it goes the way of
 * the lower button.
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
  const track = tracks.find(({ trackId }) => trackId === stopInFocus);
  const index = stops.indexOf(stopInFocus);
  const step = (direction: TrackStep) => () => {
    if (!isClaimedRef.current) onStep(direction);
  };
  return (
    <div
      className="track-switcher"
      role="group"
      aria-label="Track"
      data-stop={stopInFocus === WHOLE_MIX ? 'mix' : stopInFocus}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={{
        ...style,
        left: `${100 * STRING_MODE.now}%`,
        color: track && `oklch(var(--picture-track) ${trackHue(track.color)})`,
      }}
    >
      <Button
        variant="ghost"
        size="icon"
        className="track-switcher__button"
        title="Track above"
        disabled={index <= 0}
        onClick={step('previous')}
      >
        <ChevronUp />
      </Button>
      <span
        className="track-switcher__icon"
        role="img"
        aria-label={track ? getTrackName(track) : 'Whole mix'}
      >
        {track ? getInstrumentIcon(track.instrument) : <AudioLines />}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="track-switcher__button"
        title="Track below"
        disabled={index >= stops.length - 1}
        onClick={step('next')}
      >
        <ChevronDown />
      </Button>
    </div>
  );
};

export default TrackSwitcher;
