import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Magnet,
  MoveHorizontal,
  Play,
  Repeat,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { type Track } from '../tracks/types';
import { ActionButton, IconButton, ToggleButton } from './EditButtons';
import EditPath from './EditPath';
import { formatPosition } from '../../shared/formatPosition';
import PlacingControls from './PlacingControls';
import { type SongPlacing, useSongEditing } from './useSongEditing';

type SongControlsProps = {
  tracks: Track[];
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  /** Whether one was found. `beats` are even ones otherwise. */
  hasBeat: boolean;
  onGoTo: (time: number, history?: number) => void;
};

/** Edits a section of the whole song, or all of it. */
const SongControls = ({
  tracks,
  beats,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
  onGoTo,
}: SongControlsProps) => {
  const [asked, setAsked] = useState<SongPlacing | null>(null);
  const editing = useSongEditing({
    tracks,
    beats,
    isOnBeat,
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
    <div className="edit-sheet">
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

      <div className="edit-sheet__row">
        <div className="edit-sheet__selection" role="status">
          <span className="edit-sheet__name">
            {placing
              ? `To ${formatPosition(editing.placeTime)}`
              : `${formatPosition(part.start)} – ${formatPosition(part.end)}`}
          </span>
          <span className="edit-sheet__detail">
            {placing
              ? 'Go to where it should begin'
              : describeLength(part, isOnBeat, editing.isRendering)}
          </span>
        </div>
        {!placing && (
          <IconButton
            title="Hear it"
            onClick={editing.listen}
            disabled={isEmpty}
          >
            <Play />
          </IconButton>
        )}
      </div>

      {placing ? (
        <PlacingControls
          {...common}
          isCopy={placing.isCopy}
          onPlace={editing.place}
          onCancel={editing.cancelPlacing}
        />
      ) : (
        <>
          <div className="edit-sheet__row">
            <ActionButton
              label="Remove"
              icon={<Trash2 />}
              onClick={editing.remove}
              disabled={isEmpty || isAll}
            />
            <ActionButton
              label="Repeat"
              icon={<Repeat />}
              onClick={editing.repeat}
              disabled={isEmpty}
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
          <div className="edit-sheet__row">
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
          </div>
        </>
      )}
    </div>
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
