import { Redo, Undo } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { getHistoryInView } from '../timeline/zoomSignals';
import { type Track } from '../tracks/types';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import { IconButton } from './EditButtons';
import { getInstrumentDisplayName } from '../classification/instrumentIcons';
import NoteControls, { DEFAULT_NOTE_SETTINGS } from './NoteControls';
import SongControls from './SongControls';
import { getEvenBeats } from '../selection/parts';
import { getPartFinder } from '../selection/partFinder';
import { useTrackInFocus } from '../selection/useTrackInFocus';
import './EditBottomSheet.css';

/** Five rows of buttons, or two on a short screen. */
const SNAP_POINT_PX = 264;
const SMALL_SNAP_POINT_PX = 108;

type EditBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  /** With `history`, it also shows that many seconds of what was heard. */
  onGoTo: (time: number, history?: number) => void;
  onShowEffects: () => void;
  tracks: Track[];
  beats: readonly number[];
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

/**
 * Edits what the picture shows (spec 014): a note, more of its track, or a
 * section of the whole song. Which kind of part stays while one looks at other
 * tracks. When the sheet opens, and from the mix to a track, the zoom decides.
 */
const EditBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  onGoTo,
  onShowEffects,
  tracks,
  beats,
  undo,
  redo,
  canUndo,
  canRedo,
}: EditBottomSheetProps) => {
  const { trackInFocus, isMixInFocus } = useTrackInFocus();
  const { totalTime } = usePlaybackService();
  const [noteSettings, setNoteSettings] = useState(DEFAULT_NOTE_SETTINGS);
  const [isOnBeatWanted, setIsOnBeatWanted] = useState(true);
  const track = tracks.find(({ trackId }) => trackId === trackInFocus);
  const hasBeat = beats.length > 1;
  const mixBeats = useMemo(
    () => (hasBeat ? beats : getEvenBeats(totalTime)),
    [hasBeat, beats, totalTime],
  );
  const common = {
    // Without a beat, nothing can be on it.
    isOnBeat: hasBeat && isOnBeatWanted,
    onOnBeatChange: setIsOnBeatWanted,
    onGoTo,
  };
  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={
        isMixInFocus ? 'All tracks' : track ? getTrackName(track) : 'Edit notes'
      }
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
      {track && isMixInFocus && (
        <SelectWhatIsShown key="mix">
          <SongControls
            {...common}
            tracks={tracks}
            beats={mixBeats}
            hasBeat={hasBeat}
          />
        </SelectWhatIsShown>
      )}
      {track && !isMixInFocus && (
        <SelectWhatIsShown key="track">
          <NoteControls
            key={track.trackId}
            {...common}
            beats={beats}
            settings={noteSettings}
            onSettingsChange={setNoteSettings}
            track={track}
            onShowEffects={onShowEffects}
          />
        </SelectWhatIsShown>
      )}
    </BottomSheet>
  );
};

/** Once, before anything of it is seen. The view stays as it is. */
const SelectWhatIsShown = ({ children }: { children: ReactNode }) => {
  // Those inside are there by now, and answer.
  useLayoutEffect(() => getPartFinder()?.onZoom(getHistoryInView()), []);
  return children;
};

function getTrackName({ instrument, fileName }: Track): string {
  return instrument && instrument !== 'unknown'
    ? getInstrumentDisplayName(instrument)
    : fileName;
}

export default EditBottomSheet;
