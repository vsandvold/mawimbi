import { AudioLines } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent } from 'react';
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

const STEP_OF_KEY: Record<string, TrackStep> = {
  ArrowUp: 'next',
  ArrowDown: 'previous',
};

type TrackSwitcherProps = {
  tracks: Track[];
  /** What one can go to, from the bottom to the top. */
  stops: readonly FocusStop[];
  stopInFocus: FocusStop;
  onStep: (step: TrackStep) => void;
  style?: CSSProperties;
};

/**
 * Right of the beam, while a drawer is open: the icon of the track in focus
 * (spec 014, goal 6). Touches go through it to the timeline, where a swipe
 * changes the track. The arrow keys do so here, for those who cannot swipe.
 */
const TrackSwitcher = ({
  tracks,
  stops,
  stopInFocus,
  onStep,
  style,
}: TrackSwitcherProps) => {
  const track = tracks.find(({ trackId }) => trackId === stopInFocus);
  const handleKeyDown = (event: KeyboardEvent) => {
    const step = STEP_OF_KEY[event.key];
    if (!step) return;
    event.preventDefault();
    onStep(step);
  };
  return (
    <div
      className="track-switcher"
      role="slider"
      tabIndex={0}
      aria-label="Track"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={stops.length - 1}
      aria-valuenow={stops.indexOf(stopInFocus)}
      aria-valuetext={track ? getTrackName(track) : 'The whole mix'}
      data-stop={stopInFocus === WHOLE_MIX ? 'mix' : stopInFocus}
      onKeyDown={handleKeyDown}
      style={{
        ...style,
        left: `${100 * STRING_MODE.now}%`,
        color: track && `oklch(0.8 0.17 ${trackHue(track.color)})`,
      }}
    >
      {track ? getInstrumentIcon(track.instrument) : <AudioLines />}
    </div>
  );
};

export default TrackSwitcher;
