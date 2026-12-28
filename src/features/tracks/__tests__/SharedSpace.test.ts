import { vi } from 'vitest';
import * as Tone from 'tone';
import { mapSpaceAmount } from '../EffectsChain';
import MixerService from '../MixerService';
import SharedSpace, { getSpaceLevels, SpaceSend } from '../SharedSpace';

const makeNode = () =>
  new Tone.Gain() as unknown as Tone.Gain & {
    connect: ReturnType<typeof vi.fn>;
  };

function setUp() {
  const source = makeNode();
  const output = makeNode();
  const space = new SharedSpace(output);
  vi.mocked(Tone.Gain).mockClear();
  const send = new SpaceSend(source, space, output);
  const [dry, wet] = vi
    .mocked(Tone.Gain)
    .mock.results.map(({ value }) => value as Tone.Gain);
  return { source, output, space, send, dry, wet };
}

const reverb = () => vi.mocked(Tone.Reverb).mock.results[0].value;

describe('SharedSpace', () => {
  it('makes one reverb for all tracks', () => {
    const mixer = new MixerService();
    for (const id of ['a', 'b', 'c']) {
      mixer.createChannel(id);
      mixer.retrieveChannel(id)!.setEffectAmount('space', 50);
    }

    expect(Tone.Reverb).toHaveBeenCalledTimes(1);
    expect(mixer.retrieveChannel('b')!.getEffectAmount('space')).toBe(50);
  });

  it('survives the track that made it', () => {
    const mixer = new MixerService();
    mixer.createChannel('a');
    mixer.retrieveChannel('a')!.setEffectAmount('space', 50);

    mixer.deleteChannel('a');

    expect(reverb().dispose).not.toHaveBeenCalled();
  });
});

describe('SpaceSend', () => {
  it('makes no reverb while the amount is 0', () => {
    const { send, dry, output } = setUp();
    send.setAmount(0);

    expect(Tone.Reverb).not.toHaveBeenCalled();
    expect(dry.connect).toHaveBeenCalledWith(output);
  });

  it('reaches the reverb only with an amount', () => {
    const { send, wet } = setUp();

    send.setAmount(50);
    expect(wet.connect).toHaveBeenCalledWith(reverb());
    expect(wet.gain.value).toBeCloseTo(getSpaceLevels(50).wet);
    // The value from before would be heard on the way.
    expect(wet.gain.rampTo).not.toHaveBeenCalled();

    send.setAmount(0);
    expect(wet.disconnect).toHaveBeenCalled();
  });

  it('has its amount from the first sample on, for the export', () => {
    const output = makeNode();
    new SpaceSend(makeNode(), new SharedSpace(output), output, 50);

    const { dry, wet } = getSpaceLevels(50);
    expect(Tone.Gain).toHaveBeenCalledWith(
      expect.objectContaining({ gain: dry }),
    );
    expect(Tone.Gain).toHaveBeenCalledWith(
      expect.objectContaining({ gain: wet }),
    );
    expect(Tone.Reverb).toHaveBeenCalledTimes(1);
  });

  it('changes the amount without connecting anew', () => {
    const { send, wet } = setUp();
    send.setAmount(20);
    send.setAmount(80);

    expect(wet.connect).toHaveBeenCalledTimes(1);
    expect(wet.gain.rampTo).toHaveBeenCalledWith(
      getSpaceLevels(80).wet,
      expect.any(Number),
    );
  });
});

describe('getSpaceLevels', () => {
  it('is the original at 0, and keeps the power at any amount', () => {
    expect(getSpaceLevels(0)).toEqual({ dry: 1, wet: 0 });
    for (const amount of [1, 50, 100]) {
      const { dry, wet } = getSpaceLevels(amount);
      expect(dry ** 2 + wet ** 2).toBeCloseTo(1);
      expect((Math.atan2(wet, dry) * 2) / Math.PI).toBeCloseTo(
        mapSpaceAmount(amount).wet,
      );
    }
  });
});
