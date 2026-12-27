import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useMessage from '../../shared/message';
import { openProjectFile } from '../project/projectFile';
import { ProjectFileError } from '../project/projectFileContent';
import { addProject, askToKeepStorage } from '../project/ProjectStorageService';

/** Adds the project in a file to the stored ones, and goes there. */
export const useOpenProjectFile = () => {
  const navigate = useNavigate();
  const message = useMessage();
  const [isOpening, setIsOpening] = useState(false);
  const isClosedRef = useRef(false);

  useEffect(() => {
    isClosedRef.current = false;
    return () => {
      isClosedRef.current = true;
    };
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      const key = `open-${crypto.randomUUID()}`;
      setIsOpening(true);
      message(`Opening ${file.name}`, { type: 'loading', key });
      try {
        const { project, loadAudio } = await openProjectFile(file);
        await addProject(project, loadAudio);
        // Not awaited: Firefox asks the user, who may take their time.
        askToKeepStorage();
        message(`Opened ${project.title}`, { type: 'success', key });
        // Whoever has gone elsewhere stays there.
        if (!isClosedRef.current) navigate(`/project/${project.id}`);
      } catch (error) {
        console.warn('[project file] Could not open', error);
        message(`Could not open ${file.name}. ${describeFailure(error)}`, {
          type: 'error',
          key,
          isLasting: true,
        });
      } finally {
        setIsOpening(false);
      }
    },
    [message, navigate],
  );

  return { openFile, isOpening };
};

function describeFailure(error: unknown): string {
  if (error instanceof ProjectFileError) return error.message;
  const isStorageFull =
    (error as DOMException | null)?.name === 'QuotaExceededError';
  return isStorageFull
    ? 'There is not enough storage. Delete a project and try again.'
    : 'Storing it failed.';
}
