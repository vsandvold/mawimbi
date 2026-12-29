// MixBus — where all tracks come together, with the effects of the whole mix
// (spec 014, decision 6). It costs as much as the effects of one track, however
// many tracks there are. `renderMix` builds the same for an export.
//
// Its Space is a reverb of its own: that of the tracks plays into the bus, so
// sending the bus there as well would go round in circles.

import * as Tone from 'tone';
import EffectsChain, {
  clampAmount,
  DEFAULT_EFFECT_AMOUNTS,
  EFFECT_ORDER,
  type EffectAmounts,
  type EffectId,
} from './EffectsChain';
import SharedSpace, { SpaceSend } from './SharedSpace';

class MixBus {
  readonly input: Tone.Gain;
  private readonly chain: EffectsChain;
  private readonly spaceSend: SpaceSend;
  private amounts: EffectAmounts = DEFAULT_EFFECT_AMOUNTS;

  constructor(destination: Tone.ToneAudioNode) {
    const { context } = destination;
    this.input = new Tone.Gain({ context });
    const output = new Tone.Gain({ context });
    this.chain = new EffectsChain(this.input, output);
    this.spaceSend = new SpaceSend(
      output,
      new SharedSpace(destination),
      destination,
    );
  }

  setEffects(amounts: EffectAmounts): void {
    for (const effectId of EFFECT_ORDER) {
      if (amounts[effectId] === this.amounts[effectId]) continue;
      this.setEffectAmount(effectId, amounts[effectId]);
    }
    this.amounts = amounts;
  }

  /** Off, and without the echoes that would sound when they are on again. */
  reset(): void {
    this.chain.rest();
    this.setEffects(DEFAULT_EFFECT_AMOUNTS);
    this.chain.wake();
  }

  private setEffectAmount(effectId: EffectId, amount: number): void {
    if (effectId === 'space') this.spaceSend.setAmount(clampAmount(amount));
    else this.chain.setAmount(effectId, amount);
  }
}

export default MixBus;
