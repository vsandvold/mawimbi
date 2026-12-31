import { Magnet } from 'lucide-react';
import { type Track } from '../tracks/types';
import { type Clipboard } from './clipboard';
import EditActions from './EditActions';
import { ToggleButton } from './EditButtons';
import { MixEffectSliders, PartEffectSliders } from './EffectSliders';
import EditStatus, { type StatusSlot } from './EditStatus';
import { formatPosition } from '../../shared/formatPosition';
import ModeSlider from './ModeSlider';
import { type MovedByHand } from './MovedByHand';
import { CHANGING, type EditMode } from './partChanges';
import PartDrawer, { type DrawerName } from './PartDrawer';
import SectionShift from './SectionShift';
import { useSongEditing } from './useSongEditing';

type SongControlsProps = {
  tracks: Track[];
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  /** Whether one was found. `beats` are even ones otherwise. */
  hasBeat: boolean;
  movedByHand: MovedByHand;
  clipboard: Clipboard;
  onGoTo: (time: number) => void;
  drawer: DrawerName;
  statusSlot: StatusSlot;
  mode: EditMode;
  onModeChange: (mode: EditMode) => void;
  isMoreOpen: boolean;
  onMoreChange: (isOpen: boolean) => void;
};

/** Changes a section of the whole song, or all of it. */
const SongControls = ({
  tracks,
  beats,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
  movedByHand,
  clipboard,
  onGoTo,
  drawer,
  statusSlot,
  mode,
  onModeChange,
  isMoreOpen,
  onMoreChange,
}: SongControlsProps) => {
  const editing = useSongEditing({
    tracks,
    beats,
    isOnBeat,
    movedByHand,
    isHoldable: drawer === 'edit',
    mode,
    clipboard,
    onGoTo,
  });
  const { part, isAll } = editing;
  const isEffects = drawer === 'effects';
  const isEmpty = part.end <= part.start;

  return (
    <PartDrawer
      drawer={drawer}
      actions={
        isEffects ? undefined : (
          <EditActions
            mode={mode}
            onModeChange={onModeChange}
            onCopy={editing.copy}
            canCopy={!isEmpty}
            onPaste={editing.paste}
            canPaste={!isEmpty && editing.canPaste}
            onDelete={editing.remove}
            canDelete={!isEmpty && !isAll}
            isMoreOpen={isMoreOpen}
            onMoreChange={onMoreChange}
          />
        )
      }
    >
      <EditStatus
        slot={statusSlot}
        name={isAll ? 'Whole mix' : `Section ${editing.sectionNumber}`}
        detail={`${formatPosition(part.start)} – ${formatPosition(part.end)} · ${describeLength(part, isOnBeat, editing.isRendering)}`}
      />
      {isEffects ? (
        isAll ? (
          <MixEffectSliders />
        ) : (
          <PartEffectSliders changes={editing.changes} />
        )
      ) : isMoreOpen ? (
        <div className="part-drawer__more">
          <ToggleButton
            label="On beat"
            icon={<Magnet />}
            isOn={isOnBeat}
            onClick={() => {
              if (!isOnBeat) editing.alignToBeat();
              onOnBeatChange(!isOnBeat);
            }}
            disabled={!hasBeat}
          />
          {!isAll && (
            <SectionShift
              unit={isOnBeat ? 'beat' : 'moment'}
              canShift={editing.canShiftSection}
              onShift={editing.shiftSection}
            />
          )}
        </div>
      ) : (
        <ModeSlider changes={editing.changes} />
      )}
    </PartDrawer>
  );
};

function describeLength(
  { start, end, count }: { start: number; end: number; count: number },
  isOnBeat: boolean,
  isRendering: boolean,
): string {
  if (isRendering) return CHANGING;
  if (!isOnBeat) return `${(end - start).toFixed(1)} s`;
  return count === 1 ? '1 beat' : `${count} beats`;
}

export default SongControls;
