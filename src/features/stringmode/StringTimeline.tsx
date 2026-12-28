// String mode, the timeline's view (spec 010). The ribbons stand still and a
// beam strikes them. Time runs sideways, through an invisible native scroller
// that takes the input and never moves anything on the screen.

import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { useMediaQuery } from '../../shared/hooks/useMediaQuery';
import { useDragScroll } from '../timeline/useDragScroll';
import { useTimelineZoom } from '../timeline/useTimelineZoom';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { type Track, type TrackColor } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import {
  getDrawerBottomStyle,
  getTrackSwitcherStyle,
  getZoomControlsStyle,
} from '../timeline/drawerStyles';
import PhantomScroller from '../timeline/PhantomScroller';
import { usePhantomHandlers } from '../timeline/usePhantomHandlers';
import { useTimelineScroll } from '../timeline/useTimelineScroll';
import ZoomControls from '../timeline/ZoomControls';
import { getSelectedNotes } from '../selection/selectedNotes';
import {
  type FocusSheet,
  getTimelineTrackTier,
  TIER_OPACITY,
} from '../timeline/timelineTrackTier';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import { DEFAULT_PIXELS_PER_SECOND } from '../timeline/zoomSignals';
import { atZoom, reducedMotion, STRING_MODE } from './flowParams';
import { createHorizontalScroller } from './horizontalScroller';
import LiveTrack from './LiveTrack';
import OverviewStrip from './OverviewStrip';
import RemovedNote from './RemovedNote';
import StringStage from './StringStage';
import StringTrack from './StringTrack';
import TrackSwitcher from './TrackSwitcher';
import { useFlowEngine } from './useFlowEngine';
import { useSelectionLight } from './useSelectionLight';
import { useTrackSwitch } from './useTrackSwitch';
import './StringMode.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type StringTimelineHandle = {
  syncScrollToTime: (time: number) => void;
};

type StringTimelineProps = {
  /** Of the whole project, in seconds. The same array until they change. */
  beats: readonly number[];
  drawerHeight: number;
  onStopRecording: () => void;
  pixelsPerSecond: number;
  recordingColor: TrackColor;
  /** The open sheet, if it is about the track in focus. */
  sheet: FocusSheet;
  tracks: Track[];
};

const StringTimeline = forwardRef<StringTimelineHandle, StringTimelineProps>(
  (
    {
      beats,
      drawerHeight,
      onStopRecording,
      pixelsPerSecond,
      recordingColor,
      sheet,
      tracks,
    },
    ref,
  ) => {
    const playback = usePlaybackService();
    const recording = useRecordingService();
    const { mutedTracks, focusedTracks, dragTargetTrackId } = useTrackService();
    const { trackInFocus } = useTrackInFocus();
    const isReduced = useMediaQuery(REDUCED_MOTION_QUERY);
    const engine = useFlowEngine();
    useLayoutEffect(() => engine.scene.setBeats(beats), [engine, beats]);
    // One object until one of them changes: the stage compares by reference.
    const params = useMemo(() => {
      const zoom = pixelsPerSecond / DEFAULT_PIXELS_PER_SECOND;
      const zoomed = atZoom(STRING_MODE, zoom);
      return isReduced ? reducedMotion(zoomed) : zoomed;
    }, [pixelsPerSecond, isReduced]);

    const phantomRef = useRef<HTMLDivElement>(null);
    const scroller = useMemo(() => createHorizontalScroller(phantomRef), []);
    // An open drawer brings its gestures, and they go with it (spec 014).
    const isDrawerOpen = sheet !== null;
    const { isClaimedRef, getIntent, stepTrack, ...gestureHandlers } =
      useTrackSwitch(tracks, engine, phantomRef, sheet, isReduced);
    const { isPinchingRef } = useTimelineZoom(phantomRef, isClaimedRef);
    const dragHandlers = useDragScroll(phantomRef, isDrawerOpen, getIntent);
    useSelectionLight(engine);
    const { isUserScrubbing, syncScrollToTime, ...scrubHandlers } =
      useTimelineScroll({
        scroller,
        pixelsPerSecond,
        isPinchingRef,
        isClaimedRef,
      });
    const phantomHandlers = usePhantomHandlers({
      gestureHandlers,
      dragHandlers,
      scrubHandlers,
      isClaimedRef,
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

    return (
      <div className="string-mode">
        {tracks.map((track, lane) => {
          const tier = getTimelineTrackTier(track, {
            mutedTracks,
            focusedTracks,
            dragTargetTrackId,
            editedTrackId: trackInFocus,
            sheet,
          });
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
          params={params}
          isPlaying={() => playback.isPlaying}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        <OverviewStrip
          engine={engine}
          getTime={getTime}
          isScrubbing={isUserScrubbing}
          isPinned={isDrawerOpen}
          getFrame={getSelectedNotes}
          totalTime={totalTime}
        />
        <PhantomScroller
          ref={phantomRef}
          spacerStyle={getSpacerStyle(totalTime * pixelsPerSecond)}
          style={getDrawerBottomStyle(drawerHeight)}
          isDragged={isDrawerOpen}
          {...phantomHandlers}
        />
        <RemovedNote
          engine={engine}
          getSilentNote={() => getSelectedNotes()?.silent ?? null}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        {isDrawerOpen && tracks.length > 1 && !recording.isTransportLocked && (
          <TrackSwitcher
            tracks={tracks}
            trackInFocus={trackInFocus}
            onStep={stepTrack}
            isClaimedRef={isClaimedRef}
            onPointerDown={gestureHandlers.handlePointerDown}
            onPointerMove={gestureHandlers.handlePointerMove}
            onPointerEnd={gestureHandlers.handlePointerEnd}
            style={getTrackSwitcherStyle(drawerHeight)}
          />
        )}
        <ZoomControls style={getZoomControlsStyle(drawerHeight)} />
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
