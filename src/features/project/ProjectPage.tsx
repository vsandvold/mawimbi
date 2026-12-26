import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import Fullscreen from '../../shared/fullscreen/Fullscreen';
import { PageContent, PageLayout } from '../../shared/layout/PageLayout';
import LogOverlay from '../../shared/log/LogOverlay';
import FrameStatsLine from '../stringmode/FrameStatsLine';
import Workstation from '../workstation/Workstation';
import './ProjectPage.css';
import {
  useAutoSave,
  useStoredTrackData,
  useFullscreen,
  useLoadProject,
  useProjectTeardown,
  useRestoreAudio,
  useTrackControlsSync,
  useTrackSideEffects,
  useUploadFile,
} from './projectPageEffects';
import { COLOR_PALETTE, type ProjectState } from './projectPageReducer';
import FloatingBackButton from './FloatingBackButton';
import LeaveRecordingDialog from './LeaveRecordingDialog';
import { ProjectDispatch } from './useProjectDispatch';
import useProjectReducer from './useProjectReducer';

const ProjectPage = () => {
  const { id } = useParams<{ id: string }>();
  const initialState = useLoadProject(id!);

  if (!initialState) {
    return null;
  }

  return <ProjectPageContent key={id} initialState={initialState} />;
};

type ProjectPageContentProps = {
  initialState: ProjectState;
};

const ProjectPageContent = ({ initialState }: ProjectPageContentProps) => {
  const [state, dispatch, undoControls] = useProjectReducer(initialState);
  const [isLogOverlayOpen, setIsLogOverlayOpen] = useState(false);

  const uploadFile = useUploadFile(dispatch);
  const [fullScreenHandle, toggleFullscreen] = useFullscreen();
  const isRestoringAudio = useRestoreAudio(initialState.tracks);
  useTrackSideEffects(state.tracks);
  useTrackControlsSync(state.tracks);
  useStoredTrackData(state.tracks);
  useProjectTeardown();
  useAutoSave(state);

  const toggleLogOverlay = useCallback(
    () => setIsLogOverlayOpen((prev) => !prev),
    [],
  );

  const recordingColor = COLOR_PALETTE[state.nextColorId];

  if (isRestoringAudio) {
    return null;
  }

  return (
    <ProjectDispatch.Provider value={dispatch}>
      <Fullscreen handle={fullScreenHandle}>
        <PageLayout>
          <PageContent>
            <Workstation
              recordingColor={recordingColor}
              tracks={state.tracks}
              uploadFile={uploadFile}
              isFullscreen={fullScreenHandle.active}
              toggleFullscreen={toggleFullscreen}
              isLogOverlayOpen={isLogOverlayOpen}
              toggleLogOverlay={toggleLogOverlay}
              undo={undoControls.undo}
              redo={undoControls.redo}
              canUndo={undoControls.canUndo}
              canRedo={undoControls.canRedo}
            />
          </PageContent>
        </PageLayout>
        <FloatingBackButton />
        <LeaveRecordingDialog />
        <LogOverlay
          isOpen={isLogOverlayOpen}
          onClose={toggleLogOverlay}
          status={<FrameStatsLine />}
        />
      </Fullscreen>
    </ProjectDispatch.Provider>
  );
};

export default ProjectPage;
