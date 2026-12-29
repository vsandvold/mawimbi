import { Ellipsis, Play, Repeat, Trash2, Undo2 } from 'lucide-react';
import { IconButton } from './EditButtons';

type DrawerActionsProps = {
  /** Whether there is anything to hear. */
  canListen: boolean;
  onListen: () => void;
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
  canListen,
  onListen,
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
    <IconButton title="Hear it" onClick={onListen} disabled={!canListen}>
      <Play />
    </IconButton>
    {isRemoved && onRestore ? (
      <IconButton title="Restore" onClick={onRestore} disabled={!canRemove}>
        <Undo2 />
      </IconButton>
    ) : (
      <IconButton title="Remove" onClick={onRemove} disabled={!canRemove}>
        <Trash2 />
      </IconButton>
    )}
    <IconButton title="Repeat" onClick={onRepeat} disabled={!canRepeat}>
      <Repeat />
    </IconButton>
    <button
      type="button"
      className="part-drawer__button part-drawer__button--icon"
      title="More"
      aria-label="More"
      aria-expanded={isMoreOpen}
      onClick={() => onMoreChange(!isMoreOpen)}
    >
      <Ellipsis />
    </button>
  </>
);

export default DrawerActions;
