// String mode, the timeline's view (spec 010). The ribbons stand still and a
// beam strikes them. Time runs sideways, through an invisible native scroller
// that takes the input and never moves anything on the screen.

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { useMediaQuery } from '../../shared/hooks/useMediaQuery';
import { useTimelineZoom } from '../../shared/hooks/useTimelineZoom';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { useTrackService } from '../tracks/useTrackService';
import {
  getDrawerBottomStyle,
  getZoomControlsStyle,
} from '../workstation/scrubber/drawerStyles';
import PhantomScroller from '../workstation/scrubber/PhantomScroller';
import { usePhantomHandlers } from '../workstation/scrubber/usePhantomHandlers';
import { useTimelineScroll } from '../workstation/scrubber/useTimelineScroll';
import { useTrackCycleGesture } from '../workstation/scrubber/useTrackCycleGesture';
import { useTuningAvailable } from '../workstation/scrubber/useTuningActivation';
import ZoomControls from '../workstation/scrubber/ZoomControls';
import {
  type TimelineViewHandle,
  type TimelineViewProps,
} from '../workstation/timelineViewTypes';
import {
  getTimelineTrackTier,
  TIER_OPACITY,
} from '../workstation/timelineTrackTier';
import { useEditMode } from '../workstation/useEditMode';
import { FlowLook } from './FlowLook';
import { STRING_MODE } from './flowParams';
import FlowTuningOverlay from './FlowTuningOverlay';
import { getFlowTuning } from './flowTuningSignals';
import { createHorizontalScroller } from './horizontalScroller';
import LiveTrack from './LiveTrack';
import StringStage from './StringStage';
import StringTrack from './StringTrack';
import { useFlowEngine } from './useFlowEngine';
import { useFlowTuning } from './useFlowTuning';
import './StringMode.css';

/** The echoes are the one thing that tuning has to build again. */
const ECHO_REST_MS = 200;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

type StringTimelineProps = TimelineViewProps & { onUnavailable: () => void };

const StringTimeline = forwardRef<TimelineViewHandle, StringTimelineProps>(
  (
    {
      drawerHeight,
      onStopRecording,
      onUnavailable,
      pixelsPerSecond,
      recordingColor,
      tracks,
    },
    ref,
  ) => {
    const playback = usePlaybackService();
    const recording = useRecordingService();
    const { mutedTracks, focusedTracks, dragTargetTrackId } = useTrackService();
    const { activeEditTrackId } = useEditMode();
    const isReduced = useMediaQuery(REDUCED_MOTION_QUERY);
    const engine = useFlowEngine();
    const lookRef = useRef(new FlowLook());
    const isTuningAvailable = useTuningAvailable();
    const { isOpen: isTuning, echoTime } = useFlowTuning();
    useEffect(() => {
      const rest = setTimeout(
        () => engine.lines.setEchoTime(echoTime),
        ECHO_REST_MS,
      );
      return () => clearTimeout(rest);
    }, [engine, echoTime]);

    const phantomRef = useRef<HTMLDivElement>(null);
    const scroller = useMemo(() => createHorizontalScroller(phantomRef), []);
    const { isPinchingRef } = useTimelineZoom(phantomRef);
    const { isCyclingRef: isTrackCyclingRef, ...trackCycleHandlers } =
      useTrackCycleGesture({
        trackIds: tracks.map((track) => track.trackId),
        cycleAxis: 'vertical',
      });
    const { isUserScrubbing, syncScrollToTime, ...scrubHandlers } =
      useTimelineScroll({
        scroller,
        pixelsPerSecond,
        isPinchingRef,
        isTrackCyclingRef,
      });
    const phantomHandlers = usePhantomHandlers({
      trackCycleHandlers,
      scrubHandlers,
      isTrackCyclingRef,
      isUserScrubbing,
      onStopRecording,
    });
    useImperativeHandle(ref, () => ({ syncScrollToTime }), [syncScrollToTime]);

    // A longer or shorter project moves the end of the scroller. The browser
    // may have cut the position off meanwhile (spec 002, C7).
    const { totalTime } = playback;
    useLayoutEffect(() => {
      if (!playback.isPlaying && !isUserScrubbing()) {
        syncScrollToTime(playback.transportTime);
      }
      // Read as a snapshot: only a new length may trigger this.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [totalTime, isUserScrubbing, syncScrollToTime]);

    // What is drawn is what is heard, except while a finger decides. During
    // the count-in the lead-in plays, but the timeline waits (spec 002, C9).
    const getTime = () => {
      if (isUserScrubbing()) return scroller.readTime(pixelsPerSecond) ?? 0;
      if (recording.isCountingIn) return playback.transportTime;
      return playback.getHeardTime();
    };
    // While a take is being recorded it is one track more.
    const { isRecording } = recording;
    const laneCount = tracks.length + (isRecording ? 1 : 0);
    const getParams = () =>
      lookRef.current.resolve(
        getFlowTuning() ?? STRING_MODE,
        pixelsPerSecond,
        isReduced,
      );

    return (
      <div className="string-mode">
        {tracks.map((track, lane) => {
          const tier = getTimelineTrackTier(
            track,
            mutedTracks,
            focusedTracks,
            dragTargetTrackId,
            activeEditTrackId,
          );
          return (
            <StringTrack
              key={track.trackId}
              track={track}
              lane={lane}
              laneCount={laneCount}
              opacity={TIER_OPACITY[tier]}
              engine={engine}
            />
          );
        })}
        {isRecording && (
          <LiveTrack
            color={recordingColor}
            lane={tracks.length}
            laneCount={laneCount}
            opacity={TIER_OPACITY.base}
            engine={engine}
          />
        )}
        <StringStage
          engine={engine}
          getTime={getTime}
          getParams={getParams}
          isPlaying={() => playback.isPlaying}
          onUnavailable={onUnavailable}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        <PhantomScroller
          ref={phantomRef}
          orientation="horizontal"
          spacerStyle={getSpacerStyle(totalTime * pixelsPerSecond)}
          style={getDrawerBottomStyle(drawerHeight)}
          {...phantomHandlers}
          onTouchMove={scrubHandlers.handleTouchMove}
          onTouchEnd={scrubHandlers.handleTouchEnd}
        />
        <ZoomControls style={getZoomControlsStyle(drawerHeight)} />
        {isTuningAvailable && isTuning && <FlowTuningOverlay />}
      </div>
    );
  },
);

StringTimeline.displayName = 'StringTimeline';

export default StringTimeline;

/** Wide enough to scroll from the first moment to the last. */
function getSpacerStyle(timelineWidth: number) {
  return { width: `calc(100% + ${timelineWidth}px)`, height: 1 };
}
