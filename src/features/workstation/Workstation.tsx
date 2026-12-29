import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { useZoom } from '../timeline/useZoom';
import { type Track, type TrackColor } from '../tracks/types';
import CountIn from './CountIn';
import Dropzone from '../../shared/dropzone/Dropzone';
import { useFileDropzone } from '../../shared/dropzone/useFileDropzone';
import EmptyTimeline from './EmptyTimeline';
import AgentBottomSheet from '../agent/AgentBottomSheet';
import { useCancelAgentRequest, useIsAfterSignIn } from '../agent/useAgentChat';
import EditBottomSheet from './EditBottomSheet';
import EffectsBottomSheet from './EffectsBottomSheet';
import MixerBottomSheet from './MixerBottomSheet';
import LyricsBottomSheet from './LyricsBottomSheet';
import RecordingBottomSheet from './RecordingBottomSheet';
import { useBeats } from '../arrange/useBeats';
import { type StringTimelineHandle } from '../stringmode/StringTimeline';
import ToolbarBottomSheet from './ToolbarBottomSheet';
import { useKeepTrackInFocus } from '../selection/useTrackInFocus';
import './Workstation.css';
import {
  useClassificationSync,
  useCountIn,
  useMicrophone,
  useSpacebarPlaybackToggle,
  useTempoSync,
  useToggleMonitoring,
  useTotalTime,
} from './workstationEffects';

// Loaded with the first track, so an empty project does not wait for it.
const StringTimeline = lazy(() => import('../stringmode/StringTimeline'));

type ActiveSheet =
  'mixer' | 'lyrics' | 'effects' | 'edit' | 'recording' | 'agent' | null;

// Toolbar dock default height: compact header (20px) + one row (48px)
const TOOLBAR_DOCK_HEIGHT = 68;

type WorkstationProps = {
  recordingColor: TrackColor;
  tracks: Track[];
  uploadFile: (file: File) => void;
  isFullscreen: boolean;
  toggleFullscreen: (state?: boolean) => void;
  isLogOverlayOpen: boolean;
  toggleLogOverlay: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  exportMix: () => void;
  canExport: boolean;
  saveProjectFile: () => void;
  canSaveProjectFile: boolean;
};

const Workstation = (props: WorkstationProps) => {
  const playback = usePlaybackService();
  const recording = useRecordingService();
  const cancelAgentRequest = useCancelAgentRequest();
  const { pixelsPerSecond } = useZoom();
  const isAfterSignIn = useIsAfterSignIn();
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(
    isAfterSignIn ? 'agent' : null,
  );
  const [isRecording, setIsRecording] = useState(false);
  const [isCountingIn, setIsCountingIn] = useState(false);
  // The toolbar dock always overlaps the timeline from the bottom.
  // Start with the dock's default height as the base drawer height.
  const [drawerHeight, setDrawerHeight] = useState(TOOLBAR_DOCK_HEIGHT);
  const [bottomSheetHeight, setBottomSheetHeight] = useState(0);
  const timelineRef = useRef<StringTimelineHandle>(null);

  const {
    recordingColor,
    tracks,
    uploadFile,
    isFullscreen,
    toggleFullscreen,
    isLogOverlayOpen,
    toggleLogOverlay,
    undo,
    redo,
    canUndo,
    canRedo,
    exportMix,
    canExport,
    saveProjectFile,
    canSaveProjectFile,
  } = props;
  const hasTracks = tracks.length > 0;
  const isMixerOpen = activeSheet === 'mixer';
  const isLyricsOpen = activeSheet === 'lyrics';
  const isEffectsOpen = activeSheet === 'effects';
  const isEditOpen = activeSheet === 'edit';
  const isRecordingOpen = activeSheet === 'recording';

  const { isDragActive, isDragAccept, isDragReject, rootProps, inputProps } =
    useFileDropzone(uploadFile);

  useSpacebarPlaybackToggle();
  useClassificationSync(tracks);
  useTempoSync(tracks);
  useTotalTime(tracks);
  useKeepTrackInFocus(tracks);
  const { beats, grid } = useBeats(tracks);

  const handleCountInComplete = useCallback(() => {
    setIsCountingIn(false);
    setIsRecording(true);
  }, []);

  const handleCountInFail = useCallback(() => setIsCountingIn(false), []);

  const countInBeat = useCountIn(
    isCountingIn,
    grid,
    handleCountInComplete,
    handleCountInFail,
  );
  useMicrophone(isRecording);
  const handleToggleMonitoring = useToggleMonitoring();

  const toggleLyrics = () =>
    setActiveSheet((prev) => (prev === 'lyrics' ? null : 'lyrics'));
  const toggleMixer = () =>
    setActiveSheet((prev) => (prev === 'mixer' ? null : 'mixer'));
  const toggleEffects = () =>
    setActiveSheet((prev) => (prev === 'effects' ? null : 'effects'));
  const toggleEdit = () =>
    setActiveSheet((prev) => (prev === 'edit' ? null : 'edit'));
  const openAgent = () => setActiveSheet('agent');
  // The toolbar mic button only opens/closes the recording drawer (spec 005
  // Decision 5) — arming lives inside the drawer's own control
  // (handleToggleRecord below). Disabled by FloatingToolbar while the
  // transport is locked, so this never fires mid-recording.
  const toggleRecordingSheet = () =>
    setActiveSheet((prev) => (prev === 'recording' ? null : 'recording'));

  const handleToggleRecord = () => {
    if (isCountingIn) {
      setIsCountingIn(false);
    } else if (isRecording) {
      setIsRecording(false);
    } else {
      // activeSheet is a single union value, so the recording drawer and
      // the effects sheet can never both be open — no separate guard
      // needed to close effects before arming (spec 005 Decision 5).
      cancelAgentRequest();
      recording.arm();
      setIsCountingIn(true);
    }
  };

  const handleStopRecording = () => {
    if (isRecording) {
      setIsRecording(false);
    } else if (isCountingIn) {
      setIsCountingIn(false);
    }
  };

  const handleContentSheetHeightChange = useCallback((height: number) => {
    // The content sheet (mixer/lyrics) stacks above the toolbar dock.
    // Total overlap = dock height + content sheet height.
    setDrawerHeight(TOOLBAR_DOCK_HEIGHT + height);
    setBottomSheetHeight(height);
  }, []);

  const handleMixerOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'mixer' : null);
  }, []);

  const handleLyricsOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'lyrics' : null);
  }, []);

  const handleEffectsOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'effects' : null);
  }, []);

  const handleEditOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'edit' : null);
  }, []);

  const handleRecordingOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'recording' : null);
  }, []);

  const handleAgentOpenChange = useCallback((open: boolean) => {
    setActiveSheet(open ? 'agent' : null);
  }, []);

  const handleRewind = useCallback(() => {
    playback.rewind();
    timelineRef.current?.syncScrollToTime(0);
    // playback is a stable ref from context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSeekTo = useCallback(
    (time: number) => {
      playback.seekTo(time);
      timelineRef.current?.syncScrollToTime(time);
    },
    // playback is a stable ref from context
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** After a tap that asked for another place, which the picture glides to. */
  const handleGoTo = useCallback(
    (time: number, history?: number) => {
      if (timelineRef.current) timelineRef.current.glideTo(time, history);
      else playback.seekTo(time);
    },
    // playback is a stable ref from context
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Show the timeline when tracks exist or when recording is active.
  // Use the recording state machine signal (not local state) so the
  // timeline stays visible during the async stop-recording transition
  // until the new track is added.
  const isRecordingActive = recording.recordingState !== 'idle';
  // The other sheets (spec 005) are unavailable
  // while recording or counting in — every sheet toggle stays inert so the
  // recording drawer is the only reachable one during capture.
  const isRecordingLocked = isRecordingActive || isCountingIn;
  const showTimeline =
    hasTracks ||
    isRecording ||
    isCountingIn ||
    isRecordingActive ||
    recording.isCountingIn;

  const editorDropzoneClass = isDragActive
    ? 'editor__dropzone'
    : 'editor__dropzone editor__dropzone--hidden';

  return (
    <div className="workstation">
      <div className="editor" {...rootProps}>
        <div className="editor__timeline">
          {showTimeline ? (
            <Suspense fallback={null}>
              <StringTimeline
                ref={timelineRef}
                beats={beats}
                drawerHeight={drawerHeight}
                onStopRecording={handleStopRecording}
                pixelsPerSecond={pixelsPerSecond}
                recordingColor={recordingColor}
                sheet={isEffectsOpen ? 'effects' : isEditOpen ? 'edit' : null}
                tracks={tracks}
              />
            </Suspense>
          ) : (
            <EmptyTimeline isDragActive={isDragActive} />
          )}
        </div>
        <div className={editorDropzoneClass}>
          <Dropzone
            isDragActive={isDragActive}
            isDragAccept={isDragAccept}
            isDragReject={isDragReject}
            inputProps={inputProps}
          />
        </div>
      </div>
      <ToolbarBottomSheet
        isMixerOpen={isMixerOpen}
        isLyricsOpen={isLyricsOpen}
        isEffectsOpen={isEffectsOpen}
        isEditOpen={isEditOpen}
        isRecordingOpen={isRecordingOpen}
        isRecordingLocked={isRecordingLocked}
        isEmpty={!hasTracks}
        onToggleMixer={toggleMixer}
        onToggleLyrics={toggleLyrics}
        onToggleEffects={toggleEffects}
        onToggleEdit={toggleEdit}
        onOpenAgent={openAgent}
        uploadFile={uploadFile}
        isFullscreen={isFullscreen}
        toggleFullscreen={toggleFullscreen}
        isLogOverlayOpen={isLogOverlayOpen}
        toggleLogOverlay={toggleLogOverlay}
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        exportMix={exportMix}
        canExport={canExport}
        saveProjectFile={saveProjectFile}
        canSaveProjectFile={canSaveProjectFile}
        onRewind={handleRewind}
        onToggleRecording={toggleRecordingSheet}
        sheetOffset={bottomSheetHeight}
      />
      <MixerBottomSheet
        isOpen={isMixerOpen}
        onOpenChange={handleMixerOpenChange}
        onHeightChange={handleContentSheetHeightChange}
        tracks={tracks}
      />
      <EffectsBottomSheet
        isOpen={isEffectsOpen}
        onOpenChange={handleEffectsOpenChange}
        onHeightChange={handleContentSheetHeightChange}
        onDrawerChange={setActiveSheet}
        tracks={tracks}
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
      <EditBottomSheet
        isOpen={isEditOpen}
        onOpenChange={handleEditOpenChange}
        onHeightChange={handleContentSheetHeightChange}
        onGoTo={handleGoTo}
        onDrawerChange={setActiveSheet}
        tracks={tracks}
        beats={grid}
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
      <LyricsBottomSheet
        isOpen={isLyricsOpen}
        onOpenChange={handleLyricsOpenChange}
        onHeightChange={handleContentSheetHeightChange}
        onSeekTo={handleSeekTo}
        tracks={tracks}
      />
      <AgentBottomSheet
        isOpen={activeSheet === 'agent'}
        onOpenChange={handleAgentOpenChange}
        onHeightChange={handleContentSheetHeightChange}
      />
      <RecordingBottomSheet
        isOpen={isRecordingOpen}
        onOpenChange={handleRecordingOpenChange}
        onHeightChange={handleContentSheetHeightChange}
        isCountingIn={isCountingIn}
        isRecording={isRecording}
        onToggleRecord={handleToggleRecord}
        isMonitoring={recording.isMonitoring}
        monitorVolume={recording.monitorVolume}
        onToggleMonitoring={handleToggleMonitoring}
        onMonitorVolumeChange={recording.setMonitorVolume}
      />
      {countInBeat !== null && <CountIn beat={countInBeat} />}
    </div>
  );
};

export default Workstation;
