import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileInput, Plus } from 'lucide-react';
import {
  deleteProject,
  getStorageEstimate,
  isStorageKept,
  listProjects,
  type StoredProject,
} from '../storage/ProjectStorageService';
import StorageUnavailable from '../project/StorageUnavailable';
import { Button } from '../../shared/ui/button';
import { PageContent, PageLayout } from '../../shared/layout/PageLayout';
import EmptyProjectList from './EmptyProjectList';
import ProjectList from './ProjectList';
import StorageSafety from './StorageSafety';
import StorageUsage from './StorageUsage';
import SettingsButton from './SettingsButton';
import { useOpenProjectFile } from './useOpenProjectFile';
import './HomePage.css';

export type StorageInfo = {
  usage: number | undefined;
  quota: number | undefined;
};

const HomePage = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<StoredProject[]>([]);
  const [storage, setStorage] = useState<StorageInfo>({
    usage: undefined,
    quota: undefined,
  });
  const [isKept, setIsKept] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasFailed, setHasFailed] = useState(false);
  const { openFile, isOpening } = useOpenProjectFile();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      const [projectList, estimate, kept] = await Promise.all([
        listProjects(),
        getStorageEstimate(),
        isStorageKept(),
      ]);
      setProjects(projectList);
      setStorage({ usage: estimate.usage, quota: estimate.quota });
      setIsKept(kept);
    } catch (error) {
      console.error('Failed to load projects', error);
      setHasFailed(true);
    } finally {
      setIsLoading(false);
    }
  }

  function handleCreate() {
    const id = crypto.randomUUID();
    navigate(`/project/${id}`);
  }

  const handleDelete = useCallback(
    async (id: string) => {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      const estimate = await getStorageEstimate();
      setStorage({ usage: estimate.usage, quota: estimate.quota });
    },
    [setProjects],
  );

  function handleOpen(id: string) {
    navigate(`/project/${id}`);
  }

  const chooseFile = () => fileInputRef.current?.click();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) openFile(file);
    // So that the same file can be chosen again
    e.target.value = '';
  }

  if (isLoading) {
    return (
      <PageLayout>
        <PageContent>
          <div className="home" />
        </PageContent>
      </PageLayout>
    );
  }

  const hasProjects = projects.length > 0;

  return (
    <PageLayout>
      <PageContent>
        <div className="home">
          <div className="home__header">
            <div className="home__header-row">
              <h1 className="home__title">Mawimbi</h1>
              <div className="home__header-actions">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleCreate}
                  aria-label="New project"
                >
                  <Plus size={20} />
                </Button>
                {/* No `accept`: iOS greys out endings it does not know. */}
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={chooseFile}
                  disabled={isOpening}
                  aria-label="Open project file"
                >
                  <FileInput size={18} />
                </Button>
                <SettingsButton />
              </div>
            </div>
          </div>
          <div className="home__body">
            <div className="home__list-container">
              {hasFailed ? (
                <StorageUnavailable />
              ) : hasProjects ? (
                <ProjectList
                  projects={projects}
                  onOpen={handleOpen}
                  onDelete={handleDelete}
                />
              ) : (
                <EmptyProjectList
                  onCreate={handleCreate}
                  onOpenFile={chooseFile}
                  isOpening={isOpening}
                />
              )}
              {hasProjects && (
                <div className="home__storage">
                  <StorageUsage usage={storage.usage} quota={storage.quota} />
                  <StorageSafety isKept={isKept} />
                </div>
              )}
            </div>
          </div>
        </div>
      </PageContent>
    </PageLayout>
  );
};

export default HomePage;
