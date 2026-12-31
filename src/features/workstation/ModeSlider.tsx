import DrawerSlider from './DrawerSlider';
import { EDIT_MODES } from './editModes';
import { formatChange, getScale } from './partChanges';
import { SliderGrid } from './PartDrawer';
import { type PartChanges } from './usePartChanges';

/** The same change that a finger makes to the part it holds, but finer. */
const ModeSlider = ({ changes }: { changes: PartChanges }) => {
  const { values, reasons, measure, mode } = changes;
  const { label } = EDIT_MODES.find((known) => known.mode === mode)!;
  const format = (value: number) => formatChange(mode, value, measure);
  return (
    <SliderGrid>
      <DrawerSlider
        // Another one is another slider, also for a screen reader.
        key={mode}
        label={label}
        value={values[mode]}
        scale={getScale(mode, measure)}
        format={format}
        reason={reasons[mode]}
        onChange={(value) => changes.drag(mode, value)}
        onCommit={changes.commit}
        onCancel={changes.revert}
      >
        {/* Also when it is empty, so that all sliders are equally long. */}
        <span className="part-drawer__value">
          {reasons[mode] === null && format(values[mode])}
        </span>
      </DrawerSlider>
    </SliderGrid>
  );
};

export default ModeSlider;
