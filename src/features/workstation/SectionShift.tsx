import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ActionButton } from './EditButtons';

type SectionShiftProps = {
  /** What a section goes on by. */
  unit: 'beat' | 'phrase' | 'moment';
  canShift: (direction: -1 | 1) => boolean;
  onShift: (direction: -1 | 1) => void;
};

/**
 * For a song that does not begin its parts on the first beat. It changes what
 * is selected, and nothing one hears.
 */
const SectionShift = ({ unit, canShift, onShift }: SectionShiftProps) => (
  <>
    <ActionButton
      label="Section earlier"
      title={`Let sections begin a ${unit} earlier. The sound stays.`}
      icon={<ArrowLeft />}
      onClick={() => onShift(-1)}
      disabled={!canShift(-1)}
    />
    <ActionButton
      label="Section later"
      title={`Let sections begin a ${unit} later. The sound stays.`}
      icon={<ArrowRight />}
      onClick={() => onShift(1)}
      disabled={!canShift(1)}
    />
  </>
);

export default SectionShift;
