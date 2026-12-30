import { LoaderCircle } from 'lucide-react';
import PageNotice from '../../shared/layout/PageNotice';

type ProjectLoadingProps = {
  trackCount: number;
};

const ProjectLoading = ({ trackCount }: ProjectLoadingProps) => (
  <PageNotice role="status" isLate>
    <LoaderCircle className="animate-spin" aria-hidden />
    Loading {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
  </PageNotice>
);

export default ProjectLoading;
