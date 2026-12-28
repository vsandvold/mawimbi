import { Check, Magnet, X } from 'lucide-react';
import { ActionButton, ToggleButton } from './EditButtons';

type PlacingControlsProps = {
  isCopy: boolean;
  onPlace: () => void;
  onCancel: () => void;
  isOnBeat: boolean;
  onOnBeatChange: (isOnBeat: boolean) => void;
  hasBeat: boolean;
};

/** While one looks for the place that something is moved or copied to. */
const PlacingControls = ({
  isCopy,
  onPlace,
  onCancel,
  isOnBeat,
  onOnBeatChange,
  hasBeat,
}: PlacingControlsProps) => (
  <div className="part-drawer__placing">
    <p className="part-drawer__placing-hint">Go to where it should begin</p>
    <ActionButton
      label={isCopy ? 'Copy here' : 'Move here'}
      icon={<Check />}
      onClick={onPlace}
    />
    <ActionButton label="Cancel" icon={<X />} onClick={onCancel} />
    <ToggleButton
      label="On beat"
      icon={<Magnet />}
      isOn={isOnBeat}
      onClick={() => onOnBeatChange(!isOnBeat)}
      disabled={!hasBeat}
    />
  </div>
);

export default PlacingControls;
