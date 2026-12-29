import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from './EditButtons';

type PlaceStepperProps = {
  stepName: 'beat' | 'moment';
  onStep: (direction: -1 | 1) => void;
};

/** Goes to a place more exactly than a finger on the timeline can. */
const PlaceStepper = ({ stepName, onStep }: PlaceStepperProps) => (
  <>
    <IconButton title={`Previous ${stepName}`} onClick={() => onStep(-1)}>
      <ChevronLeft />
    </IconButton>
    <IconButton title={`Next ${stepName}`} onClick={() => onStep(1)}>
      <ChevronRight />
    </IconButton>
  </>
);

export default PlaceStepper;
