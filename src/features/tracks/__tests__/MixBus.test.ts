import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Tone from 'tone';
import { DEFAULT_EFFECT_AMOUNTS, type EffectAmounts } from '../EffectsChain';
import MixerService from '../MixerService';

const amounts = (changed: Partial<EffectAmounts>) => ({
  ...DEFAULT_EFFECT_AMOUNTS,
  ...changed,
});
const instances = (type: unknown) =>
  vi.mocked(type as () => Tone.Gain).mock.results.map(({ value }) => value);

/** The first ones that a mixer makes. */
const getBus = () => {
  const [input, output, dry, wet] = instances(Tone.Gain);
  return { input, output, dry, wet };
};

let mixer: MixerService;

beforeEach(() => {
  mixer = new MixerService();
});

describe('MixBus', () => {
  it('gets the sound of all tracks, and that of the reverb they share', () => {
    const { input } = getBus();
    for (const id of ['a', 'b']) {
      const made = instances(Tone.Gain).length;
      mixer.createChannel(id);
      mixer.retrieveChannel(id)!.setEffectAmount('space', 50);
      // The first is what the player goes into, the second the dry sound.
      const dry = instances(Tone.Gain)[made + 1];
      expect(dry.connect).toHaveBeenCalledExactlyOnceWith(input);
    }

    const [shared] = instances(Tone.Reverb);
    expect(shared.connect).toHaveBeenCalledExactlyOnceWith(input);
  });

  it('makes no effects while all are off', () => {
    const { input, output } = getBus();
    mixer.setMixEffects(DEFAULT_EFFECT_AMOUNTS);

    expect(input.chain).toHaveBeenLastCalledWith(output);
    for (const effect of [
      Tone.BitCrusher,
      Tone.Filter,
      Tone.FeedbackDelay,
      Tone.Reverb,
    ]) {
      expect(effect).not.toHaveBeenCalled();
    }
  });

  it('puts them in the order of those of a track', () => {
    const { input, output } = getBus();
    mixer.setMixEffects(amounts({ echo: 20, tone: 30, crush: 40 }));

    expect(input.chain).toHaveBeenLastCalledWith(
      ...[Tone.BitCrusher, Tone.Filter, Tone.FeedbackDelay].map(
        (effect) => instances(effect)[0],
      ),
      output,
    );
  });

  it('has a reverb of its own, which does not play into itself', () => {
    const { input, wet } = getBus();
    mixer.createChannel('a');
    mixer.retrieveChannel('a')!.setEffectAmount('space', 50);
    mixer.setMixEffects(amounts({ space: 50 }));

    const [, own] = instances(Tone.Reverb);
    expect(wet.connect).toHaveBeenCalledExactlyOnceWith(own);
    expect(own.connect).not.toHaveBeenCalledWith(input);
  });

  it('leaves alone what did not change', () => {
    mixer.setMixEffects(amounts({ tone: 30, echo: 20 }));
    const [{ wet }] = instances(Tone.FeedbackDelay) as unknown as [
      Tone.FeedbackDelay,
    ];
    mixer.setMixEffects(amounts({ tone: 60, echo: 20 }));
    expect(wet.rampTo).not.toHaveBeenCalled();
  });

  it('forgets its echoes with a reset, and works again afterwards', () => {
    const { input, output } = getBus();
    mixer.setMixEffects(amounts({ echo: 20 }));
    mixer.resetMixEffects();
    expect(instances(Tone.FeedbackDelay)[0].dispose).toHaveBeenCalled();
    expect(input.chain).toHaveBeenLastCalledWith(output);

    mixer.setMixEffects(amounts({ echo: 20 }));
    const [, another] = instances(Tone.FeedbackDelay);
    expect(input.chain).toHaveBeenLastCalledWith(another, output);
  });
});
