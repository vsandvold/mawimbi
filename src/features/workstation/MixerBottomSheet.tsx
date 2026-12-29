import { type Track } from '../tracks/types';
import BottomSheet, {
  type HistoryControls,
} from '../../shared/bottomSheet/BottomSheet';
import Mixer from './Mixer';

type MixerBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  history: HistoryControls;
  tracks: Track[];
};

const MixerBottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  history,
  tracks,
}: MixerBottomSheetProps) => (
  <BottomSheet
    isOpen={isOpen}
    onOpenChange={onOpenChange}
    onHeightChange={onHeightChange}
    title="Mixer"
    history={history}
  >
    <Mixer tracks={tracks} />
  </BottomSheet>
);

export default MixerBottomSheet;
