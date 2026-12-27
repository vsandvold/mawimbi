import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Merge,
  Minus,
  Play,
  Plus,
  Redo,
  SlidersHorizontal,
  Split,
  Trash2,
  Undo,
  Undo2,
  Volume1,
  Volume2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  type Extent,
  SELECTION_WIDTHS,
  type SelectionWidth,
} from '../arrange/noteSelection';
import { type PlacedNote } from '../arrange/placedNotes';
import { type EventUnit } from '../notes/eventUnit';
import { getPitchName } from '../notes/pitchName';
import { MAX_CLIP_GAIN_DB, MIN_CLIP_GAIN_DB } from '../tracks/clips';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import BottomSheet from './BottomSheet';
import { getInstrumentDisplayName } from './instrumentIcons';
import { useNoteEditing } from './useNoteEditing';
import { useTrackInFocus } from './useTrackInFocus';
import './EditBottomSheet.css';

/** Four rows of buttons, or two rows of two on a short screen. */
const SNAP_POINT_PX = 212;
const SMALL_SNAP_POINT_PX = 108;

const MIN_SECTION_PHRASES = 2;
const DEFAULT_EXTENT: Extent = { width: 'note', phrases: 4 };
/** Two or three names say what a chord is. More do not fit. */
const MAX_PITCH_NAMES = 3;

const UNIT_LABELS: Record<EventUnit, string> = {
  note: 'Note',
  chord: 'Chord',
  hit: 'Hit',
};

type EditBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  onSeekTo: (time: number) => void;
  onShowEffects: () => void;
  tracks: Track[];
  beats: readonly number[];
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

/**
 * Edits the note at the beam, in String mode as it is (spec 013, N1 to N4).
 * How much is selected stays while one looks at other tracks, and until the
 * sheet is opened again.
 */
const EditBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  onSeekTo,
  onShowEffects,
  tracks,
  beats,
  undo,
  redo,
  canUndo,
  canRedo,
}: EditBottomSheetProps) => {
  const { trackInFocus } = useTrackInFocus();
  const [extent, setExtent] = useState(DEFAULT_EXTENT);
  const [isAlone, setIsAlone] = useState(false);
  const track = tracks.find(({ trackId }) => trackId === trackInFocus);
  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={track ? getTrackName(track) : 'Edit notes'}
      snapPoint={SNAP_POINT_PX}
      smallSnapPoint={SMALL_SNAP_POINT_PX}
      actions={
        <div className="edit-sheet__history">
          <IconButton title="Undo" onClick={undo} disabled={!canUndo}>
            <Undo />
          </IconButton>
          <IconButton title="Redo" onClick={redo} disabled={!canRedo}>
            <Redo />
          </IconButton>
        </div>
      }
    >
      {track && (
        <EditControls
          key={track.trackId}
          track={track}
          beats={beats}
          extent={extent}
          onExtentChange={setExtent}
          isAlone={isAlone}
          onAloneChange={setIsAlone}
          onSeekTo={onSeekTo}
          onShowEffects={onShowEffects}
        />
      )}
    </BottomSheet>
  );
};

type EditControlsProps = {
  track: Track;
  beats: readonly number[];
  extent: Extent;
  onExtentChange: (extent: Extent) => void;
  isAlone: boolean;
  onAloneChange: (isAlone: boolean) => void;
  onSeekTo: (time: number) => void;
  onShowEffects: () => void;
};

const EditControls = ({
  track,
  beats,
  extent,
  onExtentChange,
  isAlone,
  onAloneChange,
  onSeekTo,
  onShowEffects,
}: EditControlsProps) => {
  const editing = useNoteEditing({ track, beats, extent, isAlone, onSeekTo });
  const { isRemoved, isEditable, gains, phraseCount, current } = editing;
  const { width } = extent;
  const unitLabel = UNIT_LABELS[editing.unit ?? 'note'];
  const stepName = width === 'note' ? unitLabel.toLowerCase() : 'phrase';
  const canChange = isEditable && !isRemoved;

  // Counted from what is there, so that the first tap already does something.
  const phrasesLeft = phraseCount - (current?.event.phrase ?? 0);
  const phrases = Math.min(extent.phrases, phrasesLeft);
  const setPhrases = (count: number) =>
    onExtentChange({ ...extent, phrases: count });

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
            {describeSelection(editing, extent, unitLabel)}
          </span>
          <span className="edit-sheet__detail">
            {describeState(editing, track)}
          </span>
        </div>
        <IconButton
          title={`Next ${stepName}`}
          onClick={() => editing.step(1)}
          disabled={!editing.canStep(1)}
        >
          <ChevronRight />
        </IconButton>
        <IconButton
          title="Hear it"
          onClick={editing.listen}
          disabled={!isEditable}
        >
          <Play />
        </IconButton>
        <button
          type="button"
          className="edit-sheet__button edit-sheet__alone"
          title="Hear this track alone"
          aria-pressed={isAlone}
          onClick={() => onAloneChange(!isAlone)}
        >
          Alone
        </button>
      </div>

      <div
        className="edit-sheet__row edit-sheet__widths"
        role="group"
        aria-label="How much to edit"
      >
        {SELECTION_WIDTHS.map((option) => (
          <button
            key={option}
            type="button"
            className="edit-sheet__button"
            aria-pressed={option === width}
            onClick={() => onExtentChange({ ...extent, width: option })}
          >
            {getWidthLabel(option, unitLabel)}
          </button>
        ))}
      </div>

      <div className="edit-sheet__row">
        {isRemoved ? (
          <ActionButton
            label="Restore"
            icon={<Undo2 />}
            onClick={editing.restore}
            disabled={!isEditable}
          />
        ) : (
          <ActionButton
            label="Remove"
            icon={<Trash2 />}
            onClick={editing.remove}
            disabled={!isEditable}
          />
        )}
        <ActionButton
          label="Softer"
          icon={<Volume1 />}
          onClick={editing.soften}
          disabled={!canChange || gains.every((g) => g <= MIN_CLIP_GAIN_DB)}
        />
        <ActionButton
          label="Louder"
          icon={<Volume2 />}
          onClick={editing.strengthen}
          disabled={!canChange || gains.every((g) => g >= MAX_CLIP_GAIN_DB)}
        />
      </div>

      <div className="edit-sheet__row">
        <ActionButton
          label="Earlier"
          icon={<ArrowLeft />}
          onClick={editing.moveEarlier}
          disabled={!canChange}
        />
        <ActionButton
          label="Later"
          icon={<ArrowRight />}
          onClick={editing.moveLater}
          disabled={!canChange}
        />
        {width === 'note' && (
          <>
            <ActionButton
              label="Split"
              icon={<Split />}
              onClick={editing.split}
              disabled={!isEditable}
            />
            <ActionButton
              label="Join"
              icon={<Merge />}
              onClick={editing.join}
              disabled={!isEditable}
            />
          </>
        )}
        {width === 'section' && (
          <>
            <ActionButton
              label="Shorter"
              icon={<Minus />}
              onClick={() => setPhrases(phrases - 1)}
              disabled={phrases <= MIN_SECTION_PHRASES}
            />
            <ActionButton
              label="Longer"
              icon={<Plus />}
              onClick={() => setPhrases(phrases + 1)}
              disabled={phrases >= phrasesLeft}
            />
          </>
        )}
        {width === 'track' && (
          <ActionButton
            label="Effects"
            icon={<SlidersHorizontal />}
            onClick={onShowEffects}
          />
        )}
      </div>
    </div>
  );
};

type ButtonProps = {
  onClick: () => void;
  disabled?: boolean;
};

type IconButtonProps = ButtonProps & { title: string; children: ReactNode };

const IconButton = ({ title, children, ...props }: IconButtonProps) => (
  <button
    type="button"
    className="edit-sheet__button edit-sheet__button--icon"
    title={title}
    aria-label={title}
    {...props}
  >
    {children}
  </button>
);

type ActionButtonProps = ButtonProps & { label: string; icon: ReactNode };

const ActionButton = ({ label, icon, ...props }: ActionButtonProps) => (
  <button type="button" className="edit-sheet__button" {...props}>
    {icon}
    {label}
  </button>
);

type Editing = ReturnType<typeof useNoteEditing>;

function getTrackName({ instrument, fileName }: Track): string {
  return instrument && instrument !== 'unknown'
    ? getInstrumentDisplayName(instrument)
    : fileName;
}

function getWidthLabel(width: SelectionWidth, unitLabel: string): string {
  if (width === 'note') return unitLabel;
  return width[0].toUpperCase() + width.slice(1);
}

function describeSelection(
  { current, noteCount, phraseCount, isSearching }: Editing,
  { width, phrases }: Extent,
  unitLabel: string,
): string {
  if (width === 'track') return 'Whole track';
  if (!current) {
    return isSearching ? 'Finding the notes…' : 'No notes found';
  }
  if (width === 'note') {
    return `${unitLabel} ${current.index + 1} of ${noteCount}`;
  }
  const first = current.event.phrase + 1;
  const last = Math.min(phraseCount, first + phrases - 1);
  return width === 'phrase' || last === first
    ? `Phrase ${first} of ${phraseCount}`
    : `Phrases ${first}–${last} of ${phraseCount}`;
}

function describeState(editing: Editing, track: Track): string {
  const { selected, isRemoved, gains, unit, current, isSearching } = editing;
  const isOne = selected.length === 1;
  const semitones = track.pitchSemitones ?? ORIGINAL_PITCH;
  const what = isOne
    ? describePitches(selected[0], semitones)
    : `${selected.length} ${(unit ?? 'note').toLowerCase()}s`;
  const parts = selected.length > 0 ? [what] : [];
  if (isSearching && current) parts.push('looking closer…');
  if (isRemoved && (current || selected.length === 0)) parts.push('removed');
  else if (gains.length > 1) parts.push('mixed volume');
  else if (gains[0]) parts.push(formatDb(gains[0]));
  return parts.filter(Boolean).join(' · ');
}

function describePitches({ event }: PlacedNote, semitones: number): string {
  const names = event.pitches.map((midi) => getPitchName(midi + semitones));
  return [...new Set(names)].slice(0, MAX_PITCH_NAMES).join(' ');
}

function formatDb(db: number): string {
  return db > 0 ? `+${db} dB` : `−${-db} dB`;
}

export default EditBottomSheet;
