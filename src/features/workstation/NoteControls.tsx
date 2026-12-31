import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Magnet,
  Merge,
  Split,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { type PlacedNote } from '../arrange/placedNotes';
import { getPitchName } from '../notes/pitchName';
import { formatBpm, selectConfidentTempo } from '../rhythm/tempo';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Track } from '../tracks/types';
import { type Clipboard } from './clipboard';
import EditActions from './EditActions';
import { ActionButton, ToggleButton } from './EditButtons';
import EchoSyncButton from './EchoSyncButton';
import { PartEffectSliders, TrackEffectSliders } from './EffectSliders';
import EditStatus, { type StatusSlot } from './EditStatus';
import ModeSlider from './ModeSlider';
import { type MovedByHand } from './MovedByHand';
import {
  CHANGING,
  type EditMode,
  formatDb,
  formatLength,
  formatSigned,
} from './partChanges';
import PartDrawer, { type DrawerName } from './PartDrawer';
import SectionShift from './SectionShift';
import { useAlone } from './useAlone';
import { useNoteEditing } from './useNoteEditing';

/** Two or three names say what a chord is. More do not fit. */
const MAX_PITCH_NAMES = 3;

/** What stays when another track comes into focus. */
export type NoteSettings = {
  isAlone: boolean;
  /** What a drag changes. */
  mode: EditMode;
  /** Whether the other things one can do take the place of the slider. */
  isMoreOpen: boolean;
};

export const DEFAULT_NOTE_SETTINGS: NoteSettings = {
  isAlone: false,
  // The only one that also works for the whole mix.
  mode: 'volume',
  isMoreOpen: false,
};

type NoteControlsProps = {
  track: Track;
  beats: readonly number[];
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  movedByHand: MovedByHand;
  clipboard: Clipboard;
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
  clipboard,
  onGoTo,
  drawer,
  statusSlot,
  settings,
  onSettingsChange,
}: NoteControlsProps) => {
  const onChange = (change: Partial<NoteSettings>) =>
    onSettingsChange({ ...settings, ...change });
  const { isAlone, isMoreOpen, mode } = settings;
  const editing = useNoteEditing({
    track,
    beats,
    isOnBeat,
    movedByHand,
    isHoldable: drawer === 'edit',
    mode,
    clipboard,
    onGoTo,
  });
  const { isRemoved, isEditable } = editing;
  // Only Edit has the button, so only there can one see why the rest is silent.
  useAlone(track.trackId, isAlone && drawer === 'edit');
  const { width } = editing.extent;
  const isEffects = drawer === 'effects';
  const hasBeat = beats.length > 1;

  return (
    <PartDrawer
      drawer={drawer}
      actions={
        isEffects ? undefined : (
          <EditActions
            mode={mode}
            onModeChange={(mode) => onChange({ mode, isMoreOpen: false })}
            onCopy={editing.copy}
            canCopy={isEditable && !isRemoved}
            onPaste={editing.paste}
            canPaste={isEditable && editing.canPaste}
            isDeleted={isRemoved}
            onDelete={editing.remove}
            onRestore={editing.restore}
            canDelete={isEditable}
            isAlone={isAlone}
            onAloneChange={(isAlone) => onChange({ isAlone })}
            isMoreOpen={isMoreOpen}
            onMoreChange={(isMoreOpen) => onChange({ isMoreOpen })}
          />
        )
      }
    >
      <EditStatus
        slot={statusSlot}
        name={describeSelection(editing)}
        detail={
          isEffects
            ? editing.isRendering
              ? CHANGING
              : showTempo(track)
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
      ) : isMoreOpen ? (
        <MoreActions
          editing={editing}
          isOnBeat={isOnBeat}
          onOnBeatChange={onOnBeatChange}
          hasBeat={hasBeat}
        />
      ) : (
        <ModeSlider changes={editing.changes} />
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
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  hasBeat: boolean;
};

/** What is used less, and only what applies to this kind of part. */
const MoreActions = ({
  editing,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
}: MoreActionsProps) => {
  const { isRemoved, isEditable, extent } = editing;
  const canChange = isEditable && !isRemoved;
  return (
    <div className="part-drawer__more">
      <ToggleButton
        label="On beat"
        icon={<Magnet />}
        isOn={isOnBeat}
        onClick={() => onOnBeatChange(!isOnBeat)}
        disabled={!hasBeat}
      />
      {extent.width === 'note' && (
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
      {extent.width === 'section' && (
        <SectionShift
          unit={editing.shiftUnit}
          canShift={editing.canShiftSection}
          onShift={editing.shiftSection}
        />
      )}
      {extent.width === 'all' && (
        <>
          <ActionButton
            label="Begin here"
            icon={<ArrowLeftToLine />}
            onClick={editing.startHere}
            disabled={!canChange}
          />
          <ActionButton
            label="End here"
            icon={<ArrowRightToLine />}
            onClick={editing.endHere}
            disabled={!canChange}
          />
        </>
      )}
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
  if (isRemoved && (current || selected.length === 0)) parts.push('deleted');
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
