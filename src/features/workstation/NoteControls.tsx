import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Copy,
  Headphones,
  Magnet,
  Merge,
  MoveHorizontal,
  Split,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { type PlacedNote } from '../arrange/placedNotes';
import { getPitchName } from '../notes/pitchName';
import { formatBpm, selectConfidentTempo } from '../rhythm/tempo';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import DrawerActions from './DrawerActions';
import { ActionButton, ToggleButton } from './EditButtons';
import EchoSyncButton from './EchoSyncButton';
import { PartEffectSliders, TrackEffectSliders } from './EffectSliders';
import EditStatus, { type StatusSlot } from './EditStatus';
import { formatPosition } from '../../shared/formatPosition';
import { type MovedByHand } from './MovedByHand';
import { CHANGING, formatDb, formatLength, formatSigned } from './partChanges';
import PartDrawer, { type DrawerName } from './PartDrawer';
import PartSliders from './PartSliders';
import PlaceStepper from './PlaceStepper';
import PlacingControls from './PlacingControls';
import SectionShift from './SectionShift';
import { useNoteEditing } from './useNoteEditing';

/** Two or three names say what a chord is. More do not fit. */
const MAX_PITCH_NAMES = 3;

/** What stays when another track comes into focus. */
export type NoteSettings = {
  isAlone: boolean;
  /** Whether the other things one can do take the place of the sliders. */
  isMoreOpen: boolean;
};

export const DEFAULT_NOTE_SETTINGS: NoteSettings = {
  isAlone: false,
  isMoreOpen: false,
};

type NoteControlsProps = {
  track: Track;
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  movedByHand: MovedByHand;
  onGoTo: (time: number) => void;
  drawer: DrawerName;
  statusSlot: StatusSlot;
  settings: NoteSettings;
  onSettingsChange: (settings: NoteSettings) => void;
};

/** Changes a note, a phrase, a section or all of the track in focus. */
const NoteControls = ({
  track,
  beats,
  isOnBeat,
  onOnBeatChange,
  movedByHand,
  onGoTo,
  drawer,
  statusSlot,
  settings,
  onSettingsChange,
}: NoteControlsProps) => {
  const onChange = (change: Partial<NoteSettings>) =>
    onSettingsChange({ ...settings, ...change });
  const { isAlone, isMoreOpen } = settings;
  const editing = useNoteEditing({
    track,
    beats,
    isOnBeat,
    isAlone,
    movedByHand,
    isHoldable: drawer === 'edit',
    onGoTo,
  });
  const { isRemoved, isEditable, arranging } = editing;
  const { width } = editing.extent;
  const { placing } = arranging;
  const isEffects = drawer === 'effects';
  const hasBeat = beats.length > 1;

  return (
    <PartDrawer
      drawer={drawer}
      actions={
        isEffects ? undefined : placing ? (
          <PlaceStepper
            stepName={isOnBeat ? 'beat' : 'moment'}
            onStep={arranging.stepPlace}
          />
        ) : (
          <DrawerActions
            canListen={isEditable}
            onListen={editing.listen}
            isRemoved={isRemoved}
            canRemove={isEditable}
            onRemove={editing.remove}
            onRestore={editing.restore}
            canRepeat={isEditable && !isRemoved}
            onRepeat={arranging.repeat}
            isMoreOpen={isMoreOpen}
            onMoreChange={(isMoreOpen) => onChange({ isMoreOpen })}
          />
        )
      }
    >
      <EditStatus
        slot={statusSlot}
        name={
          placing
            ? `To ${formatPosition(placing.span.start)}`
            : describeSelection(editing)
        }
        detail={
          isEffects
            ? editing.isRendering
              ? CHANGING
              : showTempo(track)
            : placing
              ? ''
              : describeState(editing, track)
        }
      />
      {isEffects ? (
        width === 'all' ? (
          <TrackEffectSliders track={track} />
        ) : (
          <PartEffectSliders
            changes={editing.changes}
            echoControl={<EchoSyncButton track={track} />}
          />
        )
      ) : placing ? (
        <PlacingControls
          isCopy={placing.isCopy}
          onPlace={arranging.place}
          onCancel={arranging.cancelPlacing}
          isOnBeat={isOnBeat}
          onOnBeatChange={onOnBeatChange}
          hasBeat={hasBeat}
        />
      ) : isMoreOpen ? (
        <MoreActions
          editing={editing}
          isAlone={isAlone}
          onAloneChange={(isAlone) => onChange({ isAlone })}
          isOnBeat={isOnBeat}
          onOnBeatChange={onOnBeatChange}
          hasBeat={hasBeat}
        />
      ) : (
        <PartSliders changes={editing.changes} />
      )}
    </PartDrawer>
  );
};

/**
 * Not there unless it is certain enough. Showing the number keeps an octave
 * error visible, twice or half as fast, which such estimates often have.
 */
function showTempo(track: Track): ReactNode {
  const tempo = selectConfidentTempo(track.tempo);
  return tempo && <span title="Estimated tempo">{formatBpm(tempo.bpm)}</span>;
}

type Editing = ReturnType<typeof useNoteEditing>;

type MoreActionsProps = {
  editing: Editing;
  isAlone: boolean;
  onAloneChange: (isAlone: boolean) => void;
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  hasBeat: boolean;
};

/** In the same places, but where a whole track begins and ends, a section does. */
const MoreActions = ({
  editing,
  isAlone,
  onAloneChange,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
}: MoreActionsProps) => {
  const { arranging, isRemoved, isEditable, extent } = editing;
  const canChange = isEditable && !isRemoved;
  const isNote = extent.width === 'note';
  const isAll = extent.width === 'all';
  return (
    <div className="part-drawer__more">
      <ActionButton
        label="Split"
        icon={<Split />}
        onClick={editing.split}
        disabled={!isEditable || !isNote}
      />
      <ActionButton
        label="Join"
        icon={<Merge />}
        onClick={editing.join}
        disabled={!isEditable || !isNote}
      />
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
      <ActionButton
        label="Copy to"
        icon={<Copy />}
        onClick={() => arranging.startPlacing(true)}
        disabled={!canChange || isAll}
      />
      <ActionButton
        label="Move to"
        icon={<MoveHorizontal />}
        onClick={() => arranging.startPlacing(false)}
        disabled={!canChange || isAll}
      />
      {extent.width === 'section' ? (
        <SectionShift
          unit={editing.shiftUnit}
          canShift={editing.canShiftSection}
          onShift={editing.shiftSection}
        />
      ) : (
        <>
          <ActionButton
            label="Begin here"
            icon={<ArrowLeftToLine />}
            onClick={arranging.startHere}
            disabled={!canChange || !isAll}
          />
          <ActionButton
            label="End here"
            icon={<ArrowRightToLine />}
            onClick={arranging.endHere}
            disabled={!canChange || !isAll}
          />
        </>
      )}
      <ToggleButton
        label="Alone"
        title="Hear this track alone"
        icon={<Headphones />}
        isOn={isAlone}
        onClick={() => onAloneChange(!isAlone)}
      />
    </div>
  );
};

function describeSelection(editing: Editing): string {
  const { unitLabel, noteNumber, noteCount, phraseCount, place } = editing;
  if (editing.extent.width === 'all') return 'Whole track';
  if (noteCount === 0) {
    return editing.isSearching ? 'Finding the notes…' : 'No notes found';
  }
  switch (editing.extent.width) {
    case 'section':
      return `Section ${place.section}`;
    case 'phrase':
      return `Phrase ${place.phrase} of ${phraseCount}`;
    case 'note':
      return `${unitLabel} ${noteNumber} of ${noteCount}`;
  }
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
  if (editing.isRendering) parts.push(CHANGING);
  return parts.filter(Boolean).join(' · ');
}

/** Without "semitones": all of them have to fit into one line. */
function describeChanges({ gains, pitches, stretches }: Editing): string[] {
  const parts: string[] = [];
  if (pitches.length > 1) parts.push('mixed pitch');
  else if (pitches[0]) parts.push(formatSigned(pitches[0]));
  if (stretches.length > 1) parts.push('mixed length');
  else if (stretches[0] !== 1) parts.push(formatLength(100 * stretches[0]));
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

export default NoteControls;
