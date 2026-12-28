import { Redo, Undo } from 'lucide-react';
import { useState } from 'react';
import { type SelectionWidth } from '../arrange/noteSelection';
import { type Track } from '../tracks/types';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import { IconButton } from './EditButtons';
import { getInstrumentDisplayName } from '../classification/instrumentIcons';
import NoteControls, { DEFAULT_NOTE_SETTINGS } from './NoteControls';
import SongControls from './SongControls';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import './EditBottomSheet.css';

/** Five rows of buttons, or two on a short screen. */
const SNAP_POINT_PX = 264;
const SMALL_SNAP_POINT_PX = 108;
const DEFAULT_SONG_PART_BEATS = 8;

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
 * Edits what is at the beam, in String mode as it is (spec 013): a note, more
 * of its track, or a part of the whole song. How much is selected stays while
 * one looks at other tracks, and until the sheet is opened again.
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
  const [width, setWidth] = useState<SelectionWidth>('note');
  const [noteSettings, setNoteSettings] = useState(DEFAULT_NOTE_SETTINGS);
  const [songPartBeats, setSongPartBeats] = useState(DEFAULT_SONG_PART_BEATS);
  const [isOnBeatWanted, setIsOnBeatWanted] = useState(true);
  const track = tracks.find(({ trackId }) => trackId === trackInFocus);
  const isSong = width === 'song';
  const hasBeat = beats.length > 1;
  const common = {
    beats,
    // Without a beat, nothing can be on it.
    isOnBeat: hasBeat && isOnBeatWanted,
    onOnBeatChange: setIsOnBeatWanted,
    onSeekTo,
    onWidthChange: setWidth,
  };
  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={isSong ? 'All tracks' : track ? getTrackName(track) : 'Edit notes'}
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
      {track && isSong && (
        <SongControls
          {...common}
          tracks={tracks}
          length={songPartBeats}
          onLengthChange={setSongPartBeats}
        />
      )}
      {track && !isSong && (
        <NoteControls
          key={track.trackId}
          {...common}
          settings={noteSettings}
          onSettingsChange={setNoteSettings}
          track={track}
          width={width}
          onShowEffects={onShowEffects}
        />
      )}
    </BottomSheet>
  );
};

function getTrackName({ instrument, fileName }: Track): string {
  return instrument && instrument !== 'unknown'
    ? getInstrumentDisplayName(instrument)
    : fileName;
}

export default EditBottomSheet;
