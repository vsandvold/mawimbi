import {
  ArchiveRestore,
  ClipboardPaste,
  Copy,
  Ellipsis,
  Headphones,
  Trash2,
} from 'lucide-react';
import { ActionButton, ToggleButton } from './EditButtons';
import { EDIT_MODES } from './editModes';
import { type EditMode } from './partChanges';

type EditActionsProps = {
  /** What a drag of the part changes. */
  mode: EditMode;
  onModeChange: (mode: EditMode) => void;
  onCopy: () => void;
  canCopy: boolean;
  onPaste: () => void;
  canPaste: boolean;
  isDeleted?: boolean;
  onDelete: () => void;
  onRestore?: () => void;
  canDelete: boolean;
  /** Whether only this track is heard. Not for the mix. */
  isAlone?: boolean;
  onAloneChange?: (isAlone: boolean) => void;
  isMoreOpen: boolean;
  onMoreChange: (isOpen: boolean) => void;
};

/** What a drag does, and what is done with a tap (spec 016). */
const EditActions = ({
  mode,
  onModeChange,
  onCopy,
  canCopy,
  onPaste,
  canPaste,
  isDeleted = false,
  onDelete,
  onRestore,
  canDelete,
  isAlone = false,
  onAloneChange,
  isMoreOpen,
  onMoreChange,
}: EditActionsProps) => (
  <>
    {EDIT_MODES.map(({ mode: known, label, icon }) => (
      <ToggleButton
        key={known}
        label={label}
        icon={icon}
        isOn={known === mode}
        onClick={() => onModeChange(known)}
      />
    ))}
    <ActionButton
      label="Copy"
      icon={<Copy />}
      onClick={onCopy}
      disabled={!canCopy}
    />
    <ActionButton
      label="Paste"
      icon={<ClipboardPaste />}
      onClick={onPaste}
      disabled={!canPaste}
    />
    {isDeleted && onRestore ? (
      <ActionButton
        label="Restore"
        icon={<ArchiveRestore />}
        onClick={onRestore}
        disabled={!canDelete}
      />
    ) : (
      <ActionButton
        label="Delete"
        icon={<Trash2 />}
        onClick={onDelete}
        disabled={!canDelete}
      />
    )}
    <ToggleButton
      label="Alone"
      title="Hear this track alone"
      icon={<Headphones />}
      isOn={isAlone}
      onClick={() => onAloneChange?.(!isAlone)}
      disabled={!onAloneChange}
    />
    <ActionButton
      label="More"
      icon={<Ellipsis />}
      aria-expanded={isMoreOpen}
      onClick={() => onMoreChange(!isMoreOpen)}
    />
  </>
);

export default EditActions;
