import { type CSSProperties, forwardRef, useLayoutEffect, useRef } from 'react';
import classNames from 'classnames';
import { useStretchWithPanel } from '../../shared/bottomSheet/panelMotion';
import { type FocusStop, WHOLE_MIX } from '../selection/trackInFocus';
import { getDrawerBottomStyle } from '../timeline/drawerStyles';
import { type Track } from '../tracks/types';
import { STRING_MODE } from './flowParams';
import { type StagePalette, type Tone } from './stagePalette';
import { oklchToRgb, trackHue } from './trackLook';
import { type FlowEngine } from './useFlowEngine';

/** As `.track-tint` in `StringMode.css`. */
const FADE_MS = 240;

type TrackTintProps = {
  engine: FlowEngine;
  tracks: Track[];
  /** What one can go to, from the top to the bottom. */
  stops: readonly FocusStop[];
  stopInFocus: FocusStop | null;
  isShown: boolean;
  palette: StagePalette;
  panelHeight: number;
};

/**
 * The background while a drawer is open: a strip with a page for each stop, in
 * the colour of its track, a little left of the beam and more right of it. The
 * whole mix has no colour, so it is grey. A swipe scrolls from page to page by
 * a transform (`swipeTint`). The canvas lies over it and blends with it.
 */
const TrackTint = forwardRef<HTMLDivElement, TrackTintProps>(
  (
    { engine, tracks, stops, stopInFocus, isShown, palette, panelHeight },
    stripRef,
  ) => {
    const ref = useRef<HTMLDivElement>(null);
    useStretchWithPanel(ref, panelHeight);
    useLayoutEffect(() => {
      if (isShown) {
        engine.scene.setOverTint(true);
        return;
      }
      const timer = setTimeout(() => engine.scene.setOverTint(false), FADE_MS);
      return () => clearTimeout(timer);
    }, [engine, isShown]);

    const page = stopInFocus === null ? 0 : stops.indexOf(stopInFocus);
    return (
      <div
        ref={ref}
        className={classNames('track-tint', { 'track-tint--shown': isShown })}
        style={getDrawerBottomStyle(panelHeight)}
        aria-hidden="true"
      >
        <div
          ref={stripRef}
          className="track-tint__strip"
          style={{ '--page': Math.max(0, page) } as CSSProperties}
        >
          {stops.map((stop, index) => {
            const track = tracks.find(({ trackId }) => trackId === stop);
            const hue = track && trackHue(track.color);
            return (
              <div
                key={stop === WHOLE_MIX ? 'mix' : stop}
                className="track-tint__page"
                style={{
                  top: `${100 * index}%`,
                  background: toCss(palette.tint.left, hue),
                }}
              >
                <div
                  className="track-tint__ahead"
                  style={{
                    left: `${100 * STRING_MODE.now}%`,
                    background: toCss(palette.tint.right, hue),
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  },
);

TrackTint.displayName = 'TrackTint';

function toCss({ lightness, chroma }: Tone, hue: number | undefined): string {
  const rgb = oklchToRgb(lightness, hue === undefined ? 0 : chroma, hue ?? 0);
  return `rgb(${rgb.map((part) => Math.round(255 * part)).join(' ')})`;
}

export default TrackTint;
