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
import { useUsualPanelHeight } from '../../shared/bottomSheet/BottomSheet';
import { useMediaQuery } from '../../shared/hooks/useMediaQuery';
import { useIsDark } from '../../shared/hooks/useTheme';
import { useDragScroll } from '../timeline/useDragScroll';
import { useTimelineZoom } from '../timeline/useTimelineZoom';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { type Track, type TrackColor } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';
import { getDrawerBottomStyle } from '../timeline/drawerStyles';
import PhantomScroller from '../timeline/PhantomScroller';
import { usePhantomHandlers } from '../timeline/usePhantomHandlers';
import { useTimelineScroll } from '../timeline/useTimelineScroll';
import ZoomControls from '../timeline/ZoomControls';
import { getPartFinder } from '../selection/partFinder';
import { getSelectedNotes } from '../selection/selectedNotes';
import { type FocusStop, WHOLE_MIX } from '../selection/trackInFocus';
import {
  type FocusSheet,
  getTimelineTrackTier,
  TIER_OPACITY,
} from '../timeline/timelineTrackTier';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import { getZoomedParams } from './flowParams';
import { createHorizontalScroller } from './horizontalScroller';
import GestureHint from './GestureHint';
import LiftedPart, { type LiftedPartHandle } from './LiftedPart';
import LiveTrack from './LiveTrack';
import OverviewStrip from './OverviewStrip';
import RemovedNote from './RemovedNote';
import { DARK_STAGE, PAPER_STAGE } from './stagePalette';
import StringStage from './StringStage';
import { useCurvesPreview } from '../selection/useClipsPreview';
import { useMixCurves } from '../project/useMixCurves';
import { getCurvePoints } from '../tracks/curves';
import { getSongEnd } from '../arrange/getSongGrid';
import StringTrack from './StringTrack';
import TrackSwitcher from './TrackSwitcher';
import TrackTint from './TrackTint';
import { useFlowEngine } from './useFlowEngine';
import { useSelectionLight } from './useSelectionLight';
import { useTrackSwitch } from './useTrackSwitch';
import { useViewGlide } from './useViewGlide';
import { useZoomSettle } from './useZoomSettle';
import './StringMode.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type StringTimelineHandle = {
  syncScrollToTime: (time: number) => void;
  /** The sound goes there at once, and the picture follows. */
  glideTo: (time: number) => void;
};

type StringTimelineProps = {
  /** Of the whole project, in seconds. The same array until they change. */
  beats: readonly number[];
  /** What is covered at the bottom, with the transport buttons. */
  drawerHeight: number;
  /** The open panel alone, or 0. */
  panelHeight: number;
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
      panelHeight,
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
    const { trackInFocus, isMixInFocus } = useTrackInFocus();
    const isReduced = useMediaQuery(REDUCED_MOTION_QUERY);
    const engine = useFlowEngine();
    useLayoutEffect(() => engine.scene.setBeats(beats), [engine, beats]);
    const isDark = useIsDark();
    const palette = isDark ? DARK_STAGE : PAPER_STAGE;
    useLayoutEffect(() => engine.scene.setPalette(palette), [engine, palette]);
    // One object until one of them changes: the stage compares by reference.
    const params = useMemo(
      () => getZoomedParams(pixelsPerSecond, isReduced),
      [pixelsPerSecond, isReduced],
    );

    const tintRef = useRef<HTMLDivElement>(null);
    const phantomRef = useRef<HTMLDivElement>(null);
    const scroller = useMemo(() => createHorizontalScroller(phantomRef), []);
    // An open drawer brings its gestures, and they go with it (spec 014).
    const isDrawerOpen = sheet !== null;
    const stops = getStops(tracks);
    const usualPanelHeight = useUsualPanelHeight();
    const isMixSelected = isDrawerOpen && isMixInFocus;
    const stopInFocus = isMixSelected ? WHOLE_MIX : trackInFocus;
    const liftedPartRef = useRef<LiftedPartHandle>(null);
    const { isClaimedRef, getIntent, stepTrack, ...gestureHandlers } =
      useTrackSwitch(stops, engine, phantomRef, tintRef, sheet, isReduced, {
        onLift: (at) => liftedPartRef.current?.lift(at),
        onDrag: (distance, at) => liftedPartRef.current?.drag(distance, at),
        onLetGo: (isReleased) => liftedPartRef.current?.letGo(isReleased),
      });
    const { isPinchingRef } = useTimelineZoom(phantomRef, isClaimedRef, {
      onZoomEnd: () => zoomSettle.settle(),
      onTouch: () => zoomSettle.finish(),
    });
    useSelectionLight(engine);
    const {
      isUserScrubbing,
      syncScrollToTime,
      extendScrub,
      willResume,
      ...scrubHandlers
    } = useTimelineScroll({
      scroller,
      pixelsPerSecond,
      isPinchingRef,
      isClaimedRef,
    });
    const dragHandlers = useDragScroll({
      phantomRef,
      isEnabled: isDrawerOpen,
      getIntent,
      scroller,
      pixelsPerSecond,
      // What plays on goes past any part at once.
      findRest: (time) =>
        willResume() ? null : (getPartFinder()?.findRest(time) ?? null),
      onMoving: extendScrub,
      isReduced,
    });
    const phantomHandlers = usePhantomHandlers({
      gestureHandlers,
      dragHandlers,
      scrubHandlers,
      isClaimedRef,
      isUserScrubbing,
      onStopRecording,
    });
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
    const { glideTo, getShownTime } = useViewGlide({
      getTime,
      syncScrollToTime,
      isReduced,
    });
    const zoomSettle = useZoomSettle({
      phantomRef,
      isUserScrubbing,
      glideTo,
      isReduced,
    });
    useImperativeHandle(ref, () => ({ syncScrollToTime, glideTo }));
    // While a take is being recorded it is one track more.
    const { isRecording } = recording;
    const storedMixCurves = useMixCurves();
    const mixCurvesPreview = useCurvesPreview(WHOLE_MIX);
    const mixCurves =
      mixCurvesPreview === undefined ? storedMixCurves : mixCurvesPreview;
    const songEnd = getSongEnd(tracks);
    const mixCurve = useMemo(
      () => getCurvePoints(mixCurves?.volume ?? [], songEnd),
      [mixCurves, songEnd],
    );
    const laneCount = tracks.length + (isRecording ? 1 : 0);

    return (
      <div className="string-mode">
        {tracks.map((track, lane) => {
          const tier = getTimelineTrackTier(track, {
            mutedTracks,
            focusedTracks,
            dragTargetTrackId,
            editedTrackId: isMixSelected ? null : trackInFocus,
            sheet,
          });
          return (
            <StringTrack
              key={track.trackId}
              track={track}
              lane={lane}
              laneCount={laneCount}
              opacity={TIER_OPACITY[tier]}
              mixCurve={mixCurve}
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
        <TrackTint
          ref={tintRef}
          engine={engine}
          tracks={tracks}
          stops={stops}
          stopInFocus={stopInFocus}
          isShown={isDrawerOpen && !recording.isTransportLocked}
          palette={palette}
          panelHeight={panelHeight}
        />
        <StringStage
          engine={engine}
          drawerHeight={drawerHeight}
          getTime={getShownTime}
          params={params}
          isPlaying={() => playback.isPlaying}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        <OverviewStrip
          engine={engine}
          getTime={getShownTime}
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
          drawerHeight={drawerHeight}
          getSilentNote={() => getSelectedNotes()?.silent ?? null}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        <LiftedPart
          ref={liftedPartRef}
          style={getDrawerBottomStyle(drawerHeight)}
        />
        {!recording.isTransportLocked && <GestureHint sheet={sheet} />}
        {isDrawerOpen && stopInFocus && !recording.isTransportLocked && (
          <TrackSwitcher
            tracks={tracks}
            stops={stops}
            stopInFocus={stopInFocus}
            onStep={stepTrack}
            isClaimedRef={isClaimedRef}
            onPointerDown={gestureHandlers.handlePointerDown}
            onPointerMove={gestureHandlers.handlePointerMove}
            onPointerEnd={gestureHandlers.handlePointerEnd}
            style={getDrawerBottomStyle(usualPanelHeight)}
          />
        )}
        <ZoomControls drawerHeight={drawerHeight} />
      </div>
    );
  },
);

StringTimeline.displayName = 'StringTimeline';

export default StringTimeline;

/** What a swipe goes through, from the top to the bottom. As in the mixer. */
function getStops(tracks: Track[]): FocusStop[] {
  return [WHOLE_MIX, ...tracks.map(({ trackId }) => trackId).reverse()];
}

/** Wide enough to scroll from the first moment to the last. */
function getSpacerStyle(timelineWidth: number) {
  return { width: `calc(100% + ${timelineWidth}px)`, height: 1 };
}
