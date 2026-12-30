import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import Fullscreen from '../../shared/fullscreen/Fullscreen';
import { PageContent, PageLayout } from '../../shared/layout/PageLayout';
import LogOverlay from '../../shared/log/LogOverlay';
import SoundStatsLine from '../audio/SoundStatsLine';
import FrameStatsLine from '../stringmode/FrameStatsLine';
import { getAudibleTracks } from '../export/audibleTracks';
import { AgentChatContext, useCreateAgentChat } from '../agent/useAgentChat';
import { useExportMix } from '../export/useExportMix';
import Workstation from './Workstation';
import './ProjectPage.css';
import {
  useAutoSave,
  useStoredTrackData,
  useFullscreen,
  useCurvesSync,
  useMixEffectsSync,
  useLoadProject,
  usePitchMessages,
  useProjectBridge,
  useProjectTeardown,
  useRestoreAudio,
  useTrackControlsSync,
  useTrackSideEffects,
  useUploadFile,
} from '../project/projectPageEffects';
import {
  COLOR_PALETTE,
  type ProjectState,
} from '../project/projectPageReducer';
import { FloatingBackButton } from '../../shared/layout/BackButton';
import LeaveRecordingDialog from './LeaveRecordingDialog';
import ProjectLoading from '../project/ProjectLoading';
import StorageUnavailable from '../project/StorageUnavailable';
import { ProjectDispatch } from '../project/useProjectDispatch';
import { MixCurves } from '../project/useMixCurves';
import { ProjectEdit } from '../project/useProjectEdit';
import useProjectHistory from '../project/useProjectHistory';
import { useSaveProjectFile } from '../project/useSaveProjectFile';

const ProjectPage = () => {
  const { id } = useParams<{ id: string }>();
  const { project, hasFailed } = useLoadProject(id!);

  if (hasFailed) {
    return (
      <PageLayout>
        <PageContent>
          <StorageUnavailable />
        </PageContent>
        <FloatingBackButton />
      </PageLayout>
    );
  }
  if (!project) return null;

  return <ProjectPageContent key={id} initialState={project} />;
};

type ProjectPageContentProps = {
  initialState: ProjectState;
};

const ProjectPageContent = ({ initialState }: ProjectPageContentProps) => {
  const { history, state, canUndo, canRedo } = useProjectHistory(initialState);
  const [isLogOverlayOpen, setIsLogOverlayOpen] = useState(false);

  const uploadFile = useUploadFile(history.dispatch);
  const [fullScreenHandle, toggleFullscreen] = useFullscreen();
  const isRestoringAudio = useRestoreAudio(
    initialState.tracks,
    history.dispatch,
  );
  useTrackSideEffects(state.tracks);
  useTrackControlsSync(state.tracks);
  useMixEffectsSync(state.mixEffects);
  useCurvesSync(state.tracks, state.mixCurves);
  usePitchMessages(state.tracks);
  useStoredTrackData(state.tracks);
  useProjectTeardown();
  useAutoSave(state);
  const { exportMix, isExporting } = useExportMix(history.getState);
  const { saveProjectFile, isSavingFile } = useSaveProjectFile(
    history.getState,
  );
  useProjectBridge(history, exportMix);
  const agentChat = useCreateAgentChat(history);

  const toggleLogOverlay = useCallback(
    () => setIsLogOverlayOpen((prev) => !prev),
    [],
  );

  const canExport = !isExporting && getAudibleTracks(state.tracks).length > 0;
  const canSaveProjectFile = !isSavingFile && state.tracks.length > 0;
  const recordingColor = COLOR_PALETTE[state.nextColorId];

  if (isRestoringAudio) {
    return (
      <PageLayout>
        <PageContent>
          <ProjectLoading trackCount={initialState.tracks.length} />
        </PageContent>
        <FloatingBackButton />
      </PageLayout>
    );
  }

  return (
    <ProjectDispatch.Provider value={history.dispatch}>
      <ProjectEdit.Provider value={history.edit}>
        <AgentChatContext.Provider value={agentChat}>
          <Fullscreen handle={fullScreenHandle}>
            <PageLayout>
              <PageContent>
                <MixCurves.Provider value={state.mixCurves}>
                  <Workstation
                    recordingColor={recordingColor}
                    tracks={state.tracks}
                    uploadFile={uploadFile}
                    isFullscreen={fullScreenHandle.active}
                    toggleFullscreen={toggleFullscreen}
                    isLogOverlayOpen={isLogOverlayOpen}
                    toggleLogOverlay={toggleLogOverlay}
                    undo={history.undo}
                    redo={history.redo}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    exportMix={exportMix}
                    canExport={canExport}
                    saveProjectFile={saveProjectFile}
                    canSaveProjectFile={canSaveProjectFile}
                  />
                </MixCurves.Provider>
              </PageContent>
            </PageLayout>
            <FloatingBackButton />
            <LeaveRecordingDialog />
            <LogOverlay
              isOpen={isLogOverlayOpen}
              onClose={toggleLogOverlay}
              status={
                <>
                  <SoundStatsLine />
                  <FrameStatsLine />
                </>
              }
            />
          </Fullscreen>
        </AgentChatContext.Provider>
      </ProjectEdit.Provider>
    </ProjectDispatch.Provider>
  );
};

export default ProjectPage;
