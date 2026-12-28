import { LoaderCircle } from 'lucide-react';
import './PageNotice.css';

type ProjectLoadingProps = {
  trackCount: number;
};

const ProjectLoading = ({ trackCount }: ProjectLoadingProps) => (
  <div className="page-notice page-notice--late" role="status">
    <LoaderCircle className="animate-spin" aria-hidden />
    Loading {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
  </div>
);

export default ProjectLoading;
