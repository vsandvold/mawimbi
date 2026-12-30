import {
  ArchiveRestore,
  Ellipsis,
  Headphones,
  Repeat,
  Trash2,
} from 'lucide-react';
import { Button } from '../../shared/ui/button';
import { IconButton } from './EditButtons';

type DrawerActionsProps = {
  /** Whether only this track is heard. Not for the mix. */
  isAlone?: boolean;
  onAloneChange?: (isAlone: boolean) => void;
  isRemoved?: boolean;
  canRemove: boolean;
  onRemove: () => void;
  onRestore?: () => void;
  canRepeat: boolean;
  onRepeat: () => void;
  isMoreOpen: boolean;
  onMoreChange: (isOpen: boolean) => void;
};

/** What one does most often to a part, and the way to all the rest. */
const DrawerActions = ({
  isAlone = false,
  onAloneChange,
  isRemoved = false,
  canRemove,
  onRemove,
  onRestore,
  canRepeat,
  onRepeat,
  isMoreOpen,
  onMoreChange,
}: DrawerActionsProps) => (
  <>
    {onAloneChange && (
      <IconButton
        title="Hear this track alone"
        aria-pressed={isAlone}
        onClick={() => onAloneChange(!isAlone)}
      >
        <Headphones />
      </IconButton>
    )}
    {isRemoved && onRestore ? (
      <IconButton title="Restore" onClick={onRestore} disabled={!canRemove}>
        <ArchiveRestore />
      </IconButton>
    ) : (
      <IconButton title="Remove" onClick={onRemove} disabled={!canRemove}>
        <Trash2 />
      </IconButton>
    )}
    <IconButton title="Repeat" onClick={onRepeat} disabled={!canRepeat}>
      <Repeat />
    </IconButton>
    <Button
      variant="secondary"
      size="bar"
      title="More"
      aria-label="More"
      aria-expanded={isMoreOpen}
      onClick={() => onMoreChange(!isMoreOpen)}
    >
      <Ellipsis />
    </Button>
  </>
);

export default DrawerActions;
