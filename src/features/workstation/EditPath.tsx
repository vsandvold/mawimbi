import { type ReactNode } from 'react';
import { type TrackWidth } from '../arrange/noteSelection';

type PathStep = {
  width: TrackWidth;
  name: string;
  /** Which one of its kind the beam is in, from 1. */
  number?: number;
};

type EditPathProps = {
  steps: readonly PathStep[];
  selected: TrackWidth;
  onSelect: (width: TrackWidth) => void;
  disabled: boolean;
  /** Goes to the one before, and to the one after. */
  previous: ReactNode;
  next: ReactNode;
};

/**
 * Where one is, from the widest part to the narrowest, as in "Track, Section 2,
 * Phrase". What is narrower than the selection has no number. The zoom says the same,
 * and a tap zooms (spec 014, decision 5).
 */
const EditPath = ({
  steps,
  selected,
  onSelect,
  disabled,
  previous,
  next,
}: EditPathProps) => {
  const last = steps.findIndex(({ width }) => width === selected);
  return (
    <div className="edit-sheet__row">
      {previous}
      <div
        className="edit-sheet__path"
        role="group"
        aria-label="What is selected"
      >
        {steps.map(({ width, name, number }, index) => (
          <button
            key={width}
            type="button"
            className={
              index <= last
                ? 'edit-sheet__button edit-sheet__step--within'
                : 'edit-sheet__button'
            }
            aria-pressed={width === selected}
            onClick={() => onSelect(width)}
            disabled={disabled}
          >
            {number && index <= last ? `${name} ${number}` : name}
          </button>
        ))}
      </div>
      {next}
    </div>
  );
};

export default EditPath;
