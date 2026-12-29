import { EFFECT_ORDER, type EffectId } from '../tracks/EffectsChain';
import { type SendEffectId } from '../tracks/clips';
import { EFFECT_LABELS } from '../tracks/effectLabels';
import { type Track } from '../tracks/types';
import DrawerSlider from './DrawerSlider';
import { AMOUNT_SCALE, formatAmount } from './effectAmounts';
import { SliderGrid } from './PartDrawer';
import { type useAmountDrag } from './useAmountDrag';
import { useEffectControls } from './useEffectControls';
import { useMixEffectControls } from './useMixEffectControls';
import { type PartChanges } from './usePartChanges';

/** Of a whole track. Heard while they are dragged. */
export const TrackEffectSliders = ({ track }: { track: Track }) => (
  <LiveSliders
    controls={useEffectControls(track.trackId, track.tempo, track.echoSync)}
  />
);

/** Of the whole mix, after all tracks. */
export const MixEffectSliders = () => (
  <LiveSliders controls={useMixEffectControls()} />
);

const LiveSliders = ({
  controls,
}: {
  controls: ReturnType<typeof useAmountDrag>;
}) => (
  <SliderGrid>
    {EFFECT_ORDER.map((effectId) => (
      <DrawerSlider
        key={effectId}
        label={EFFECT_LABELS[effectId]}
        value={controls.amounts[effectId]}
        scale={AMOUNT_SCALE}
        format={formatAmount}
        onChange={(amount) => controls.drag(effectId, amount)}
        onCommit={() => controls.commit(effectId)}
        onCancel={() => controls.cancel(effectId)}
        onStep={(direction) => controls.step(effectId, direction)}
      />
    ))}
  </SliderGrid>
);

const isForParts = (effectId: EffectId): effectId is SendEffectId =>
  effectId === 'echo' || effectId === 'space';

/** Of a note, a phrase or a section. Letting go makes an edit of its clips. */
export const PartEffectSliders = ({ changes }: { changes: PartChanges }) => (
  <SliderGrid>
    {EFFECT_ORDER.map((effectId) => {
      const common = {
        label: EFFECT_LABELS[effectId],
        scale: AMOUNT_SCALE,
        format: formatAmount,
        onCommit: changes.commit,
        onCancel: changes.revert,
      };
      return isForParts(effectId) ? (
        <DrawerSlider
          key={effectId}
          {...common}
          value={changes.values[effectId]}
          reason={changes.reasons[effectId]}
          onChange={(amount) => changes.drag(effectId, amount)}
          onStep={(direction) => changes.step(effectId, direction)}
        />
      ) : (
        <DrawerSlider
          key={effectId}
          {...common}
          value={0}
          reason="Not for a part yet"
          onChange={() => {}}
          onStep={() => {}}
        />
      );
    })}
  </SliderGrid>
);
