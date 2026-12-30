import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/button';
import './BackButton.css';

type BackButtonProps = { className?: string };

/** To the list of projects, from every other page. */
const BackButton = ({ className = '' }: BackButtonProps) => (
  <Button
    asChild
    variant="ghost"
    size="icon"
    className={`back-button ${className}`}
  >
    <Link to="/" title="Back">
      <ArrowLeft />
    </Link>
  </Button>
);

/** Over a page that has no header. */
export const FloatingBackButton = () => (
  <BackButton className="back-button--floating" />
);

export default BackButton;
