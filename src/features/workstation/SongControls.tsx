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
import { type SelectionWidth } from '../arrange/noteSelection';
import { type Track } from '../tracks/types';
import { ActionButton, IconButton, ToggleButton } from './EditButtons';
import EditWidths from './EditWidths';
import { formatPosition } from '../../shared/formatPosition';
import PlacingControls from './PlacingControls';
import { FINE_STEP_S } from './useTrackArranging';
import { type SongPlacing, useSongEditing } from './useSongEditing';

/** Rounding must not switch off a button that can still do something. */
const ROUNDING = 1e-6;

type SongControlsProps = {
  tracks: Track[];
  /** In beats, also off the beat, where it need not be a whole number. */
  length: number;
  onLengthChange: (length: number) => void;
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  onWidthChange: (width: SelectionWidth) => void;
  onSeekTo: (time: number) => void;
};

/** Edits a part of the whole song, which begins at the beam. */
const SongControls = ({
  tracks,
  length,
  onLengthChange,
  beats,
  isOnBeat,
  onOnBeatChange,
  onWidthChange,
  onSeekTo,
}: SongControlsProps) => {
  const [asked, setAsked] = useState<SongPlacing | null>(null);
  const editing = useSongEditing({
    tracks,
    beats,
    isOnBeat,
    length,
    placing: asked,
    onPlacingChange: setAsked,
    onSeekTo,
  });
  const { part, placing } = editing;
  const isEmpty = part.end <= part.start;
  const smallest = isOnBeat ? 1 : FINE_STEP_S / editing.beat;
  const isLongest = part.count < length - ROUNDING;
  const changeLength = (next: number) =>
    onLengthChange(Math.max(smallest, next));
  const common = {
    isOnBeat,
    onOnBeatChange,
    hasBeat: beats.length > 1,
  };
  const stepName = isOnBeat ? 'beat' : 'moment';

  return (
    <div className="edit-sheet">
      <div className="edit-sheet__row">
        <IconButton
          title={`Previous ${stepName}`}
          onClick={() => editing.step(-1)}
          disabled={!editing.canStep(-1)}
        >
          <ChevronLeft />
        </IconButton>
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
        <IconButton
          title={`Next ${stepName}`}
          onClick={() => editing.step(1)}
          disabled={!editing.canStep(1)}
        >
          <ChevronRight />
        </IconButton>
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

      <EditWidths
        width="song"
        onWidthChange={onWidthChange}
        unitLabel="Note"
        disabled={placing !== null}
      />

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
              disabled={isEmpty}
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
              disabled={isEmpty}
            />
            <ActionButton
              label="Move to"
              icon={<MoveHorizontal />}
              onClick={() => editing.startPlacing(false)}
              disabled={isEmpty}
            />
          </div>
          <div
            className="edit-sheet__row"
            role="group"
            aria-label="Length of the part"
          >
            <ActionButton
              label="Half"
              onClick={() =>
                changeLength(
                  isOnBeat ? Math.floor(part.count / 2) : part.count / 2,
                )
              }
              disabled={part.count <= smallest + ROUNDING}
            />
            <ActionButton
              label={isOnBeat ? '− 1 beat' : '− 0.1 s'}
              onClick={() => changeLength(part.count - smallest)}
              disabled={part.count <= smallest + ROUNDING}
            />
            <ActionButton
              label={isOnBeat ? '+ 1 beat' : '+ 0.1 s'}
              onClick={() => changeLength(part.count + smallest)}
              disabled={isLongest}
            />
            <ActionButton
              label="Double"
              onClick={() => changeLength(part.count * 2)}
              disabled={isLongest}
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
              onClick={() => onOnBeatChange(!isOnBeat)}
              disabled={!common.hasBeat}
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
