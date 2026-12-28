import { useCallback, useEffect, useRef, useState } from 'react';
import useMessage, { dismissMessage } from '../../shared/message';
import { useAudioService } from '../audio/useAudioService';
import encodeWav from '../../shared/encodeWav';
import { saveFile, toFileName } from '../../shared/saveFile';
import type TrackService from '../tracks/TrackService';
import { type TrackId } from '../tracks/types';
import { PROJECT_FILE_EXTENSION, writeProjectFile } from './projectFile';
import { type ProjectState } from './projectPageReducer';
import { loadAudioData } from '../storage/ProjectStorageService';

const MESSAGE_KEY = 'save-project-file';

/** Saves the open project as one file, also when it could not be stored. */
export const useSaveProjectFile = (getState: () => ProjectState) => {
  const { trackService, recordingService } = useAudioService();
  const message = useMessage();
  const [isSavingFile, setIsSavingFile] = useState(false);
  // The state is only visible after the next render, too late for two calls
  // in a row.
  const isBusyRef = useRef(false);
  const isClosedRef = useRef(false);

  // Whoever leaves the project does not expect a file any more, and the sound
  // that is only in memory is gone.
  useEffect(() => {
    isClosedRef.current = false;
    return () => {
      isClosedRef.current = true;
      dismissMessage(MESSAGE_KEY);
    };
  }, []);

  const saveProjectFile = useCallback(async () => {
    if (isBusyRef.current || recordingService.isTransportLocked()) return;
    isBusyRef.current = true;
    setIsSavingFile(true);
    message('Saving the project file', { type: 'loading', key: MESSAGE_KEY });
    try {
      const state = getState();
      const { file, missing } = await writeProjectFile(state, (trackId) =>
        loadAudio(trackId, trackService),
      );
      if (isClosedRef.current) return;

      const fileName = toFileName(state.title, PROJECT_FILE_EXTENSION);
      saveFile(file, fileName);
      if (missing.length === 0) {
        message(`Saved ${fileName}`, { type: 'success', key: MESSAGE_KEY });
      } else {
        message(
          `Saved ${fileName} without ${missing.join(', ')}, because there is no sound.`,
          {
            type: 'warning',
            key: `${MESSAGE_KEY}-${crypto.randomUUID()}`,
            isLasting: true,
          },
        );
        dismissMessage(MESSAGE_KEY);
      }
    } catch (error) {
      console.warn('[project file] Could not save', error);
      if (isClosedRef.current) return;
      message('Could not save the project file.', {
        type: 'error',
        key: MESSAGE_KEY,
      });
    } finally {
      isBusyRef.current = false;
      setIsSavingFile(false);
    }
  }, [getState, message, recordingService, trackService]);

  return { saveProjectFile, isSavingFile };
};

/** The sound as it was uploaded or, if that was not stored, from memory. */
async function loadAudio(
  trackId: TrackId,
  trackService: TrackService,
): Promise<ArrayBuffer | null> {
  try {
    const stored = await loadAudioData(trackId);
    if (stored) return stored;
  } catch (error) {
    console.warn('[project file] Could not read a stored track', error);
  }
  const audioBuffer = trackService.retrieveAudioBuffer(trackId);
  if (!audioBuffer) return null;
  const channels = Array.from(
    { length: audioBuffer.numberOfChannels },
    (_, channel) => audioBuffer.getChannelData(channel),
  );
  return encodeWav(channels, audioBuffer.sampleRate);
}
