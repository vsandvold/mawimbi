import { type SelectionWidth } from '../arrange/noteSelection';

const WIDTHS: readonly SelectionWidth[] = [
  'note',
  'phrase',
  'section',
  'track',
  'song',
];

type EditWidthsProps = {
  width: SelectionWidth;
  onWidthChange: (width: SelectionWidth) => void;
  /** What one note of the track is called. */
  unitLabel: string;
  disabled: boolean;
};

const EditWidths = ({
  width,
  onWidthChange,
  unitLabel,
  disabled,
}: EditWidthsProps) => (
  <div
    className="edit-sheet__row edit-sheet__widths"
    role="group"
    aria-label="How much to edit"
  >
    {WIDTHS.map((option) => (
      <button
        key={option}
        type="button"
        className="edit-sheet__button"
        aria-pressed={option === width}
        onClick={() => onWidthChange(option)}
        disabled={disabled}
      >
        {option === 'note' ? unitLabel : capitalize(option)}
      </button>
    ))}
  </div>
);

function capitalize(word: string): string {
  return word[0].toUpperCase() + word.slice(1);
}

export default EditWidths;
