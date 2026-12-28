import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRight,
  ChevronsRightLeft,
  Copy,
  Magnet,
  Merge,
  MoveHorizontal,
  Play,
  Repeat,
  Scissors,
  SlidersHorizontal,
  Split,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  Volume1,
  Volume2,
} from 'lucide-react';
import { type TrackWidth } from '../arrange/noteSelection';
import { type PlacedNote } from '../arrange/placedNotes';
import { type EventUnit } from '../tracks/eventUnit';
import { getPitchName } from '../notes/pitchName';
import {
  MAX_CLIP_GAIN_DB,
  MAX_STRETCH,
  MIN_CLIP_GAIN_DB,
  MIN_STRETCH,
} from '../tracks/clips';
import { MAX_SEMITONES, MIN_SEMITONES, ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import { ActionButton, IconButton, ToggleButton } from './EditButtons';
import EditPath from './EditPath';
import { formatPosition } from '../../shared/formatPosition';
import PlacingControls from './PlacingControls';
import { useNoteEditing } from './useNoteEditing';

/** Two or three names say what a chord is. More do not fit. */
const MAX_PITCH_NAMES = 3;

const UNIT_LABELS: Record<EventUnit, string> = {
  note: 'Note',
  chord: 'Chord',
  hit: 'Hit',
};

/** How it sounds, or where it is in the song. All buttons do not fit. */
type Page = 'sound' | 'arrange';

/** What stays when another track comes into focus. */
export type NoteSettings = {
  isAlone: boolean;
  page: Page;
};

export const DEFAULT_NOTE_SETTINGS: NoteSettings = {
  isAlone: false,
  page: 'sound',
};

type NoteControlsProps = {
  track: Track;
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  onGoTo: (time: number, history?: number) => void;
  onShowEffects: () => void;
  settings: NoteSettings;
  onSettingsChange: (settings: NoteSettings) => void;
};

/** Edits a note, a phrase, a section or all of the track in focus. */
const NoteControls = ({
  track,
  beats,
  isOnBeat,
  onOnBeatChange,
  onGoTo,
  onShowEffects,
  settings,
  onSettingsChange,
}: NoteControlsProps) => {
  const onChange = (change: Partial<NoteSettings>) =>
    onSettingsChange({ ...settings, ...change });
  const { isAlone, page } = settings;
  const editing = useNoteEditing({
    track,
    beats,
    isOnBeat,
    isAlone,
    onGoTo,
  });
  const { isRemoved, isEditable, beatCount, place, arranging } = editing;
  const { width } = editing.extent;
  const { placing } = arranging;
  const unitLabel = UNIT_LABELS[editing.unit ?? 'note'];
  const canChange = isEditable && !isRemoved;

  const stepName =
    placing || (width === 'section' && beatCount !== null)
      ? 'beat'
      : width === 'note'
        ? unitLabel.toLowerCase()
        : 'phrase';

  return (
    <div className="edit-sheet">
      <EditPath
        steps={[
          { width: 'all', name: 'Track' },
          { width: 'section', name: 'Section', number: place.section },
          { width: 'phrase', name: 'Phrase', number: place.phrase },
          { width: 'note', name: unitLabel, number: place.note },
        ]}
        selected={width}
        onSelect={editing.select}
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
              ? `To ${formatPosition(placing.span.start)}`
              : describeSelection(editing, unitLabel)}
          </span>
          <span className="edit-sheet__detail">
            {placing
              ? 'Go to where it should begin'
              : describeState(editing, track)}
          </span>
        </div>
        {!placing && (
          <>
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
              onClick={() => onChange({ isAlone: !isAlone })}
            >
              Alone
            </button>
          </>
        )}
      </div>

      {placing ? (
        <PlacingControls
          isCopy={placing.isCopy}
          onPlace={arranging.place}
          onCancel={arranging.cancelPlacing}
          isOnBeat={isOnBeat}
          onOnBeatChange={onOnBeatChange}
          hasBeat={beats.length > 1}
        />
      ) : (
        <>
          {page === 'sound' ? (
            <SoundRows
              editing={editing}
              onArrange={() => onChange({ page: 'arrange' })}
            />
          ) : (
            <ArrangeRows
              editing={editing}
              width={width}
              isOnBeat={isOnBeat}
              onOnBeatChange={onOnBeatChange}
              hasBeat={beats.length > 1}
              onSound={() => onChange({ page: 'sound' })}
            />
          )}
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
            {width === 'all' && (
              <ActionButton
                label="Effects"
                icon={<SlidersHorizontal />}
                onClick={onShowEffects}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};

type Editing = ReturnType<typeof useNoteEditing>;

type SoundRowsProps = { editing: Editing; onArrange: () => void };

const SoundRows = ({ editing, onArrange }: SoundRowsProps) => {
  const { isRemoved, isEditable, gains, pitches, stretches } = editing;
  const canChange = isEditable && !isRemoved;
  const canTune = canChange && editing.isTunable;
  return (
    <>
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
        <ActionButton label="Arrange" icon={<Scissors />} onClick={onArrange} />
      </div>

      <div className="edit-sheet__row">
        <ActionButton
          label="Lower"
          icon={<ArrowDown />}
          onClick={editing.lower}
          disabled={!canTune || pitches.every((n) => n <= MIN_SEMITONES)}
        />
        <ActionButton
          label="Higher"
          icon={<ArrowUp />}
          onClick={editing.higher}
          disabled={!canTune || pitches.every((n) => n >= MAX_SEMITONES)}
        />
        <ActionButton
          label="Shorter"
          icon={<ChevronsRightLeft />}
          onClick={editing.shorten}
          disabled={!canTune || stretches.some(isShortest)}
        />
        <ActionButton
          label="Longer"
          icon={<ChevronsLeftRight />}
          onClick={editing.lengthen}
          disabled={!canTune || stretches.some(isLongest)}
        />
      </div>
    </>
  );
};

type ArrangeRowsProps = {
  editing: Editing;
  width: TrackWidth;
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  hasBeat: boolean;
  onSound: () => void;
};

const ArrangeRows = ({
  editing: { arranging, isRemoved, isEditable },
  width,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
  onSound,
}: ArrangeRowsProps) => {
  const canChange = isEditable && !isRemoved;
  return (
    <>
      <div className="edit-sheet__row">
        <ActionButton
          label="Repeat"
          icon={<Repeat />}
          onClick={arranging.repeat}
          disabled={!canChange}
        />
        {width === 'all' ? (
          <>
            <ActionButton
              label="Begin here"
              onClick={arranging.startHere}
              disabled={!canChange}
            />
            <ActionButton
              label="End here"
              onClick={arranging.endHere}
              disabled={!canChange}
            />
          </>
        ) : (
          <>
            <ActionButton
              label="Copy to"
              icon={<Copy />}
              onClick={() => arranging.startPlacing(true)}
              disabled={!canChange}
            />
            <ActionButton
              label="Move to"
              icon={<MoveHorizontal />}
              onClick={() => arranging.startPlacing(false)}
              disabled={!canChange}
            />
          </>
        )}
        <ActionButton label="Sound" icon={<Volume2 />} onClick={onSound} />
      </div>
      <div className="edit-sheet__row">
        <ToggleButton
          label="Fade in"
          icon={<TrendingUp />}
          isOn={arranging.isFadedIn}
          onClick={() => arranging.toggleFade('in')}
          disabled={!canChange}
        />
        <ToggleButton
          label="Fade out"
          icon={<TrendingDown />}
          isOn={arranging.isFadedOut}
          onClick={() => arranging.toggleFade('out')}
          disabled={!canChange}
        />
        <ToggleButton
          label="On beat"
          icon={<Magnet />}
          isOn={isOnBeat}
          onClick={() => onOnBeatChange(!isOnBeat)}
          disabled={!hasBeat}
        />
      </div>
    </>
  );
};

function describeSelection(editing: Editing, unitLabel: string): string {
  const { noteNumber, noteCount, phrases, phraseCount, beatCount } = editing;
  const { width } = editing.extent;
  if (width === 'all') return 'Whole track';
  if (!phrases) {
    return editing.isSearching ? 'Finding the notes…' : 'No notes found';
  }
  if (width === 'note') return `${unitLabel} ${noteNumber} of ${noteCount}`;
  if (beatCount !== null) {
    return beatCount === 1 ? '1 beat' : `${beatCount} beats`;
  }
  const [first, last] = [phrases.first + 1, phrases.last + 1];
  return last === first
    ? `Phrase ${first} of ${phraseCount}`
    : `Phrases ${first}–${last} of ${phraseCount}`;
}

function describeState(editing: Editing, track: Track): string {
  const { selected, isRemoved, unit, current, isSearching } = editing;
  const isOne = selected.length === 1;
  const semitones = track.pitchSemitones ?? ORIGINAL_PITCH;
  const what = isOne
    ? describePitches(selected[0], semitones)
    : `${selected.length} ${(unit ?? 'note').toLowerCase()}s`;
  const parts = selected.length > 0 ? [what] : [];
  if (isSearching && current) parts.push('looking closer…');
  if (isRemoved && (current || selected.length === 0)) parts.push('removed');
  else parts.push(...describeChanges(editing));
  if (editing.isRendering) parts.push('changing…');
  return parts.filter(Boolean).join(' · ');
}

/** Without "semitones": all four have to fit between two buttons. */
function describeChanges({ gains, pitches, stretches }: Editing): string[] {
  const parts: string[] = [];
  if (pitches.length > 1) parts.push('mixed pitch');
  else if (pitches[0]) parts.push(formatSigned(pitches[0]));
  if (stretches.length > 1) parts.push('mixed length');
  else if (stretches[0] !== 1) parts.push(formatStretch(stretches[0]));
  if (gains.length > 1) parts.push('mixed volume');
  else if (gains[0]) parts.push(formatDb(gains[0]));
  return parts;
}

function describePitches(
  { event, semitones }: PlacedNote,
  trackSemitones: number,
): string {
  const shift = semitones + trackSemitones;
  const names = event.pitches.map((midi) => getPitchName(midi + shift));
  return [...new Set(names)].slice(0, MAX_PITCH_NAMES).join(' ');
}

function formatDb(db: number): string {
  return `${formatSigned(db)} dB`;
}

function formatStretch(stretch: number): string {
  return `${Math.round(100 * stretch)} %`;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `−${-value}`;
}

const STRETCH_TOLERANCE = 1e-6;

function isShortest(stretch: number): boolean {
  return stretch <= MIN_STRETCH + STRETCH_TOLERANCE;
}

function isLongest(stretch: number): boolean {
  return stretch >= MAX_STRETCH - STRETCH_TOLERANCE;
}

export default NoteControls;
