import { type ReactNode } from 'react';
import { EFFECT_ORDER } from '../tracks/EffectsChain';
import { EFFECT_LABELS } from '../tracks/effectLabels';
import { type Track } from '../tracks/types';
import DrawerSlider from './DrawerSlider';
import { AMOUNT_SCALE, formatAmount } from './effectAmounts';
import EchoSyncButton from './EchoSyncButton';
import { SliderGrid } from './PartDrawer';
import { type useAmountDrag } from './useAmountDrag';
import { useEffectControls } from './useEffectControls';
import { useMixEffectControls } from './useMixEffectControls';
import { type PartChanges } from './usePartChanges';

/** Of a whole track. Heard while they are dragged. */
export const TrackEffectSliders = ({ track }: { track: Track }) => (
  <LiveSliders
    controls={useEffectControls(track.trackId, track.tempo, track.echoSync)}
    echoControl={<EchoSyncButton track={track} />}
  />
);

/** Of the whole mix, after all tracks. */
export const MixEffectSliders = () => (
  <LiveSliders controls={useMixEffectControls()} />
);

type LiveSlidersProps = {
  controls: ReturnType<typeof useAmountDrag>;
  /** Shares the row of Echo. */
  echoControl?: ReactNode;
};

const LiveSliders = ({ controls, echoControl }: LiveSlidersProps) => (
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
      >
        {effectId === 'echo' && echoControl}
      </DrawerSlider>
    ))}
  </SliderGrid>
);

type PartEffectSlidersProps = {
  changes: PartChanges;
  /** Shares the row of Echo. */
  echoControl?: ReactNode;
};

/** Of a note, a phrase or a section. Letting go makes an edit of its clips. */
export const PartEffectSliders = ({
  changes,
  echoControl,
}: PartEffectSlidersProps) => (
  <SliderGrid>
    {EFFECT_ORDER.map((effectId) => (
      <DrawerSlider
        key={effectId}
        label={EFFECT_LABELS[effectId]}
        value={changes.values[effectId]}
        scale={AMOUNT_SCALE}
        format={formatAmount}
        reason={changes.reasons[effectId]}
        onChange={(amount) => changes.drag(effectId, amount)}
        onCommit={changes.commit}
        onCancel={changes.revert}
      >
        {effectId === 'echo' && echoControl}
      </DrawerSlider>
    ))}
  </SliderGrid>
);
