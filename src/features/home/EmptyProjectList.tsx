import { Button } from '../../shared/ui/button';

type EmptyProjectListProps = {
  onCreate: () => void;
  onOpenFile: () => void;
  isOpening: boolean;
};

const EmptyProjectList = ({
  onCreate,
  onOpenFile,
  isOpening,
}: EmptyProjectListProps) => {
  return (
    <div className="home__empty">
      <span className="text-muted-foreground">
        No projects yet. Create one to get started.
      </span>
      <Button size="lg" className="home__create-button" onClick={onCreate}>
        Create Project
      </Button>
      <Button variant="ghost" onClick={onOpenFile} disabled={isOpening}>
        Open project file
      </Button>
    </div>
  );
};

export default EmptyProjectList;
