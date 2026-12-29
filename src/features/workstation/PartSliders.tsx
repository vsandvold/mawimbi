import DrawerSlider from './DrawerSlider';
import { type ChangeKind, formatChange, getScale } from './partChanges';
import { SliderGrid } from './PartDrawer';
import { type PartChanges } from './usePartChanges';

const LABELS: readonly [ChangeKind, string][] = [
  ['pitch', 'Pitch'],
  ['length', 'Length'],
  ['volume', 'Volume'],
  ['time', 'Time'],
];

/** The same changes that a finger makes to the part it holds, as sliders. */
const PartSliders = ({ changes }: { changes: PartChanges }) => {
  const { values, reasons, isOnBeat } = changes;
  return (
    <SliderGrid>
      {LABELS.map(([kind, label]) => (
        <DrawerSlider
          key={kind}
          label={label}
          value={values[kind]}
          scale={getScale(kind, isOnBeat)}
          format={(value) => formatChange(kind, value, isOnBeat)}
          reason={reasons[kind]}
          onChange={(value) => changes.drag(kind, value)}
          onCommit={changes.commit}
          onCancel={changes.revert}
        >
          {/* Also when it is empty, so that all sliders are equally long. */}
          <span className="part-drawer__value">
            {reasons[kind] === null &&
              formatChange(kind, values[kind], isOnBeat)}
          </span>
        </DrawerSlider>
      ))}
    </SliderGrid>
  );
};

export default PartSliders;
