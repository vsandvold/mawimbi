import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Magnet,
  MoveHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { type Track } from '../tracks/types';
import DrawerActions from './DrawerActions';
import { ActionButton, IconButton, ToggleButton } from './EditButtons';
import EditPath from './EditPath';
import EditStatus, { type StatusSlot } from './EditStatus';
import { formatPosition } from '../../shared/formatPosition';
import { type MovedByHand } from './MovedByHand';
import PartDrawer, { type DrawerName } from './PartDrawer';
import PartSliders from './PartSliders';
import PlacingControls from './PlacingControls';
import { type SongPlacing, useSongEditing } from './useSongEditing';

type SongControlsProps = {
  tracks: Track[];
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  /** Whether one was found. `beats` are even ones otherwise. */
  hasBeat: boolean;
  movedByHand: MovedByHand;
  onGoTo: (time: number, history?: number) => void;
  onDrawerChange: (drawer: DrawerName) => void;
  statusSlot: StatusSlot;
  isMoreOpen: boolean;
  onMoreChange: (isOpen: boolean) => void;
};

/** Edits a section of the whole song, or all of it. */
const SongControls = ({
  tracks,
  beats,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
  movedByHand,
  onGoTo,
  onDrawerChange,
  statusSlot,
  isMoreOpen,
  onMoreChange,
}: SongControlsProps) => {
  const [asked, setAsked] = useState<SongPlacing | null>(null);
  const editing = useSongEditing({
    tracks,
    beats,
    isOnBeat,
    movedByHand,
    placing: asked,
    onPlacingChange: setAsked,
    onGoTo,
  });
  const { part, placing, isAll } = editing;
  const isEmpty = part.end <= part.start;
  const common = {
    isOnBeat,
    onOnBeatChange,
    hasBeat,
  };
  const stepName = isOnBeat ? 'beat' : 'moment';

  return (
    <PartDrawer
      className="edit-sheet"
      drawer="edit"
      onDrawerChange={onDrawerChange}
      path={
        <EditPath
          steps={[
            { width: 'all', name: 'Mix' },
            {
              width: 'section',
              name: 'Section',
              number: editing.sectionNumber,
            },
          ]}
          selected={isAll ? 'all' : 'section'}
          onSelect={(width) =>
            editing.select(width === 'all' ? 'all' : 'section')
          }
          disabled={placing !== null}
          previous={
            <IconButton
              title={`Previous ${stepName}`}
              onClick={() => editing.step(-1)}
              disabled={!editing.canStep(-1)}
            >
              <ChevronLeft />
            </IconButton>
          }
          next={
            <IconButton
              title={`Next ${stepName}`}
              onClick={() => editing.step(1)}
              disabled={!editing.canStep(1)}
            >
              <ChevronRight />
            </IconButton>
          }
        />
      }
      actions={
        !placing && (
          <DrawerActions
            canListen={!isEmpty}
            onListen={editing.listen}
            canRemove={!isEmpty && !isAll}
            onRemove={editing.remove}
            canRepeat={!isEmpty}
            onRepeat={editing.repeat}
            isMoreOpen={isMoreOpen}
            onMoreChange={onMoreChange}
          />
        )
      }
    >
      <EditStatus
        slot={statusSlot}
        name={
          placing
            ? `To ${formatPosition(editing.placeTime)}`
            : `${formatPosition(part.start)} – ${formatPosition(part.end)}`
        }
        detail={
          placing ? '' : describeLength(part, isOnBeat, editing.isRendering)
        }
      />
      {placing ? (
        <PlacingControls
          {...common}
          isCopy={placing.isCopy}
          onPlace={editing.place}
          onCancel={editing.cancelPlacing}
        />
      ) : isMoreOpen ? (
        <div className="part-drawer__more">
          <ToggleButton
            label="Fade in"
            icon={<TrendingUp />}
            isOn={editing.isFadedIn}
            onClick={() => editing.toggleFade('in')}
            disabled={isEmpty}
          />
          <ToggleButton
            label="Fade out"
            icon={<TrendingDown />}
            isOn={editing.isFadedOut}
            onClick={() => editing.toggleFade('out')}
            disabled={isEmpty}
          />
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
          <ActionButton
            label="Copy to"
            icon={<Copy />}
            onClick={() => editing.startPlacing(true)}
            disabled={isEmpty || isAll}
          />
          <ActionButton
            label="Move to"
            icon={<MoveHorizontal />}
            onClick={() => editing.startPlacing(false)}
            disabled={isEmpty || isAll}
          />
        </div>
      ) : (
        <PartSliders changes={editing.changes} />
      )}
    </PartDrawer>
  );
};

function describeLength(
  { start, end, count }: { start: number; end: number; count: number },
  isOnBeat: boolean,
  isRendering: boolean,
): string {
  if (isRendering) return 'changing…';
  if (!isOnBeat) return `${(end - start).toFixed(1)} s`;
  return count === 1 ? '1 beat' : `${count} beats`;
}

export default SongControls;
