import {
  type CSSProperties,
  forwardRef,
  PropsWithChildren,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import { usePlaybackService } from '../../playback/usePlaybackService';
import { type Track } from '../../tracks/types';
import { type TimelineViewHandle } from '../timelineViewTypes';
import { useTimelineZoom } from '../../../shared/hooks/useTimelineZoom';
import Playhead, { type PlayheadHandle } from './Playhead';
import PhantomScroller from './PhantomScroller';
import ScrubberTilt from './ScrubberTilt';
import ScrubberViewport from './ScrubberViewport';
import TuningOverlay from './TuningOverlay';
import ZoomControls from './ZoomControls';
import { getDrawerBottomStyle, getZoomControlsStyle } from './drawerStyles';
import { usePhantomHandlers } from './usePhantomHandlers';
import { useTuningAvailable } from './useTuningActivation';
import { useScrubberGeometry } from './useScrubberGeometry';
import { useScrubberScroll, useSpacerHeight } from './useScrubberScroll';
import { useTrackCycleGesture } from './useTrackCycleGesture';
import { useTuningOverlay } from './useTuningOverlay';
import './Scrubber.css';

export type ScrubberHandle = TimelineViewHandle;

type ScrubberProps = PropsWithChildren<{
  drawerHeight: number;
  onStopRecording: () => void;
  pixelsPerSecond: number;
  tracks: Track[];
}>;

const Scrubber = forwardRef<ScrubberHandle, ScrubberProps>((props, ref) => {
  const playback = usePlaybackService();
  const { drawerHeight, onStopRecording, pixelsPerSecond, tracks } = props;
  const trackIds = tracks.map((track) => track.trackId);

  const phantomRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<PlayheadHandle>(null);

  const {
    containerRef,
    viewportStyle,
    tiltStyle,
    geometry,
    playheadFraction,
    visibleHeight,
    timelinePaddingTopPx,
    timelinePaddingBottomPx,
    runwayWindowTopPx,
    playheadWidthFraction,
  } = useScrubberGeometry(drawerHeight);

  const isTuningAvailable = useTuningAvailable();
  const {
    config: tuningConfig,
    close: closeTuning,
    selectPreset: selectTuningPreset,
    setValue: setTuningValue,
  } = useTuningOverlay();

  const { isPinchingRef } = useTimelineZoom(phantomRef);

  const { isCyclingRef: isTrackCyclingRef, ...trackCycleHandlers } =
    useTrackCycleGesture({ trackIds });

  const { isUserScrubbing, syncScrollToTime, ...scrubHandlers } =
    useScrubberScroll({
      phantomRef,
      offsetRef,
      playheadRef,
      pixelsPerSecond,
      isPinchingRef,
      isTrackCyclingRef,
      tracks,
    });

  const phantomHandlers = usePhantomHandlers({
    trackCycleHandlers,
    scrubHandlers,
    isTrackCyclingRef,
    isUserScrubbing,
    onStopRecording,
  });

  const spacerHeight = useSpacerHeight(offsetRef);

  useImperativeHandle(ref, () => ({ syncScrollToTime }), [syncScrollToTime]);

  // Re-map the scroll position to the transport time whenever the solved
  // geometry changes the time↔scroll mapping — drawer open/close, window
  // resize, orientation change, fullscreen/address-bar transitions
  // (mawimbi#462). During playback the animation loop re-syncs every frame
  // anyway; while stopped or paused, a stale scrollTop would leave content
  // drifted off the playhead line. Skipped while a user scrub is in
  // flight — transportTime is stale until the debounced seek commits, and
  // that seek re-derives the time from the final scroll position anyway
  // (see isUserScrubbing). Layout effect so it runs after the new padding
  // custom properties have been committed to the DOM.
  useLayoutEffect(() => {
    if (!playback.isPlaying && !isUserScrubbing()) {
      syncScrollToTime(playback.transportTime);
    }
    // playback is a stable service bridge; transportTime is read as a
    // snapshot on purpose — only geometry changes should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    visibleHeight,
    timelinePaddingTopPx,
    timelinePaddingBottomPx,
    isUserScrubbing,
    syncScrollToTime,
  ]);

  const zoomControlsStyle = getZoomControlsStyle(drawerHeight);
  const scrubberStyle = getScrubberStyle(
    playheadFraction,
    timelinePaddingTopPx,
    timelinePaddingBottomPx,
    runwayWindowTopPx,
    visibleHeight,
  );

  return (
    <div className="scrubber" style={scrubberStyle}>
      <ScrubberViewport style={viewportStyle}>
        <ScrubberTilt
          ref={containerRef}
          offsetRef={offsetRef}
          style={tiltStyle}
        >
          {props.children}
        </ScrubberTilt>
      </ScrubberViewport>
      <PhantomScroller
        ref={phantomRef}
        spacerStyle={{ height: spacerHeight }}
        style={getDrawerBottomStyle(drawerHeight)}
        {...phantomHandlers}
      />
      <Playhead
        ref={playheadRef}
        visibleHeight={visibleHeight}
        meterWidthFraction={playheadWidthFraction}
      />
      <ZoomControls style={zoomControlsStyle} />
      {isTuningAvailable && tuningConfig && (
        <TuningOverlay
          config={tuningConfig}
          geometry={geometry}
          close={closeTuning}
          selectPreset={selectTuningPreset}
          setValue={setTuningValue}
        />
      )}
    </div>
  );
});

Scrubber.displayName = 'Scrubber';

export default Scrubber;

/**
 * Exposes the playhead's screen-space position, the timeline's
 * projection-corrected content padding, and the runway's canvas window (the
 * pre-transform local-Y span that can project into view) as CSS custom
 * properties on the shared ancestor. Timeline.css, the playhead overlay,
 * and the spectrogram canvases all inherit these, so layout (where "now"
 * is scrolled to), geometry (the 3D transform), and canvas coverage stay
 * anchored to the same runway instead of drifting apart.
 */
function getScrubberStyle(
  playheadFraction: number,
  timelinePaddingTopPx: number,
  timelinePaddingBottomPx: number,
  runwayWindowTopPx: number,
  visibleHeight: number,
): CSSProperties {
  return {
    '--playhead-fraction': playheadFraction,
    '--timeline-padding-top': `${timelinePaddingTopPx}px`,
    '--timeline-padding-bottom': `${timelinePaddingBottomPx}px`,
    '--runway-window-top': `${runwayWindowTopPx}px`,
    '--runway-window-bottom': `${visibleHeight}px`,
  } as CSSProperties;
}
