import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { getTrackName } from '../classification/trackName';
import { usePlaybackService } from '../playback/usePlaybackService';
import { getHistoryInView } from '../timeline/zoomSignals';
import { type Track } from '../tracks/types';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import {
  DrawerTitle,
  HistoryButtons,
  type HistoryButtonsProps,
  MIX_NAME,
} from './DrawerHeader';
import NoteControls, { DEFAULT_NOTE_SETTINGS } from './NoteControls';
import { type StatusSlot } from './EditStatus';
import { MovedByHand } from './MovedByHand';
import {
  type DrawerName,
  PART_DRAWER_HEIGHT_PX,
  PART_DRAWER_SMALL_HEIGHT_PX,
} from './PartDrawer';
import SongControls from './SongControls';
import { getEvenBeats } from '../selection/parts';
import { getPartFinder } from '../selection/partFinder';
import { useTrackInFocus } from '../selection/useTrackInFocus';

type PartBottomSheetProps = HistoryButtonsProps & {
  /** Which one is open, if any. */
  drawer: DrawerName | null;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  /** With `history`, it also shows that many seconds of what was heard. */
  onGoTo: (time: number, history?: number) => void;
  onDrawerChange: (drawer: DrawerName) => void;
  tracks: Track[];
  beats: readonly number[];
};

/**
 * The drawers Edit and Effects (spec 014). Both change what the picture shows: a
 * note, more of its track, or a section of the whole song. They are one sheet,
 * so what is selected stays from one to the other. Which kind of part stays
 * while one looks at other tracks. When the sheet opens, and from the mix to a
 * track, the zoom decides.
 */
const PartBottomSheet = ({
  drawer,
  onOpenChange,
  onHeightChange,
  onGoTo,
  onDrawerChange,
  tracks,
  beats,
  ...history
}: PartBottomSheetProps) => {
  const { trackInFocus, isMixInFocus } = useTrackInFocus();
  const { totalTime } = usePlaybackService();
  const [noteSettings, setNoteSettings] = useState(DEFAULT_NOTE_SETTINGS);
  const [isOnBeatWanted, setIsOnBeatWanted] = useState(true);
  // For as long as the project is open, also while the sheet is not.
  const [movedByHand] = useState(() => new MovedByHand());
  const [statusSlot, setStatusSlot] = useState<StatusSlot>(null);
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
    onGoTo,
    onDrawerChange,
    statusSlot,
  };
  return (
    <BottomSheet
      isOpen={drawer !== null}
      onOpenChange={onOpenChange}
      onHeightChange={onHeightChange}
      title={
        <DrawerTitle
          name={
            isMixInFocus
              ? MIX_NAME
              : track
                ? getTrackName(track)
                : drawer === 'effects'
                  ? 'Effects'
                  : 'Edit notes'
          }
        >
          <span
            ref={setStatusSlot}
            className="part-drawer__subtitle edit-status"
            role="status"
          />
        </DrawerTitle>
      }
      snapPoint={PART_DRAWER_HEIGHT_PX}
      smallSnapPoint={PART_DRAWER_SMALL_HEIGHT_PX}
      actions={<HistoryButtons {...history} />}
    >
      {drawer && track && isMixInFocus && (
        <SelectWhatIsShown key="mix">
          <SongControls
            {...common}
            drawer={drawer}
            tracks={tracks}
            beats={mixBeats}
            hasBeat={hasBeat}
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
  useLayoutEffect(() => getPartFinder()?.onZoom(getHistoryInView()), []);
  return children;
};

export default PartBottomSheet;
