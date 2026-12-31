import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { getHistoryInView } from '../timeline/zoomSignals';
import { type Track } from '../tracks/types';
import BottomSheet, {
  type HistoryControls,
} from '../../shared/bottomSheet/BottomSheet';
import { type Copy } from './clipboard';
import NoteControls, { DEFAULT_NOTE_SETTINGS } from './NoteControls';
import { type StatusSlot } from './EditStatus';
import { MovedByHand } from './MovedByHand';
import { type DrawerName } from './PartDrawer';
import SongControls from './SongControls';
import { getEvenBeats } from '../selection/parts';
import { getPartFinder } from '../selection/partFinder';
import { useTrackInFocus } from '../selection/useTrackInFocus';

type PartBottomSheetProps = {
  history: HistoryControls;
  /** Which one is open, if any. */
  drawer: DrawerName | null;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  onGoTo: (time: number) => void;
  tracks: Track[];
  beats: readonly number[];
  statusSlot: StatusSlot;
};

/**
 * The panels Edit and Effects (spec 014). Only one is open at a time. Both
 * change what the picture shows: a note, more of its track, or a section of the
 * whole song. The kind of part stays while one looks at other tracks. When one
 * of them opens, and from the mix to a track, the zoom decides.
 */
const PartBottomSheet = ({
  drawer,
  onOpenChange,
  onHeightChange,
  onGoTo,
  tracks,
  beats,
  statusSlot,
  history,
}: PartBottomSheetProps) => {
  const { trackInFocus, isMixInFocus } = useTrackInFocus();
  const { totalTime } = usePlaybackService();
  const [noteSettings, setNoteSettings] = useState(DEFAULT_NOTE_SETTINGS);
  const [isOnBeatWanted, setIsOnBeatWanted] = useState(true);
  // For as long as the project is open, also while the sheet is not.
  const [movedByHand] = useState(() => new MovedByHand());
  const [copy, setCopy] = useState<Copy | null>(null);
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
    movedByHand,
    clipboard: { copy, onCopy: setCopy },
    onGoTo,
    statusSlot,
  };
  return (
    <BottomSheet
      // Each is a panel of its own. What was begun in one ends with it.
      key={drawer}
      isOpen={drawer !== null}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={drawer === 'effects' ? 'Effects' : 'Edit'}
      history={history}
    >
      {drawer && track && isMixInFocus && (
        <SelectWhatIsShown key="mix">
          <SongControls
            {...common}
            drawer={drawer}
            tracks={tracks}
            beats={mixBeats}
            hasBeat={hasBeat}
            mode={noteSettings.mode}
            onModeChange={(mode) =>
              setNoteSettings({ ...noteSettings, mode, isMoreOpen: false })
            }
            isMoreOpen={noteSettings.isMoreOpen}
            onMoreChange={(isMoreOpen) =>
              setNoteSettings({ ...noteSettings, isMoreOpen })
            }
          />
        </SelectWhatIsShown>
      )}
      {drawer && track && !isMixInFocus && (
        <SelectWhatIsShown key="track">
          <NoteControls
            key={track.trackId}
            {...common}
            drawer={drawer}
            beats={beats}
            settings={noteSettings}
            onSettingsChange={setNoteSettings}
            track={track}
          />
        </SelectWhatIsShown>
      )}
    </BottomSheet>
  );
};

/** Once, before anything of it is seen. The view stays as it is. */
const SelectWhatIsShown = ({ children }: { children: ReactNode }) => {
  // Those inside are there by now, and answer.
  useLayoutEffect(() => getPartFinder()?.onOpen(getHistoryInView()), []);
  return children;
};

export default PartBottomSheet;
