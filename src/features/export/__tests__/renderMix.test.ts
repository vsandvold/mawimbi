import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECT_AMOUNTS } from '../../tracks/EffectsChain';
import { getClipTailSeconds, getMaxTailSeconds } from '../mixTail';
import { finishMix } from '../renderMix';

const mix = (...samples: number[]) => Float32Array.from(samples);

describe('finishMix', () => {
  it('leaves a mix that fits as it is', () => {
    const { channels, reductionDb } = finishMix([mix(1, -0.5)], 2);
    expect(channels).toEqual([mix(1, -0.5)]);
    expect(reductionDb).toBe(0);
  });

  it('turns down both sides alike, by what the louder one is over', () => {
    const { channels, reductionDb } = finishMix([mix(0.5, 1), mix(-2, 0)], 2);
    expect(channels).toEqual([mix(0.25, 0.5), mix(-1, 0)]);
    expect(reductionDb).toBeCloseTo(6.02, 2);
  });

  it('keeps the tail of either side until it is 60 dB down', () => {
    const { channels } = finishMix(
      [mix(1, 0, 0.002, 0.0005, 0), mix(0, 0, 0, 0.0011, 0.0009)],
      1,
    );
    expect(channels.map(({ length }) => length)).toEqual([4, 4]);
  });

  it('keeps silence that belongs to a track', () => {
    expect(finishMix([mix(1, 0, 0, 0)], 3).channels[0]).toHaveLength(3);
  });

  it('copes with silence throughout', () => {
    const { channels, reductionDb } = finishMix([mix(0, 0, 0)], 2);
    expect(channels).toEqual([mix(0, 0)]);
    expect(reductionDb).toBe(0);
  });
});

describe('getMaxTailSeconds', () => {
  const tail = (amounts: object, bpm?: number) =>
    getMaxTailSeconds(
      { ...DEFAULT_EFFECT_AMOUNTS, ...amounts },
      bpm ? { subdivision: 'quarter', bpm } : null,
    );

  it('is nothing without effects that sound on', () => {
    expect(tail({ crush: 100, tone: 100 })).toBe(0);
  });

  it('covers the whole reverb, after the last echo', () => {
    expect(tail({ space: 1 })).toBeGreaterThan(4);
    expect(tail({ space: 1, echo: 50 })).toBeCloseTo(
      tail({ space: 1 }) + tail({ echo: 50 }),
    );
  });

  it('grows with the feedback and with a slower tempo', () => {
    expect(tail({ echo: 100 })).toBeGreaterThan(tail({ echo: 10 }));
    expect(tail({ echo: 50 }, 60)).toBeCloseTo(4 * tail({ echo: 50 }));
  });
});

describe('getClipTailSeconds', () => {
  it('is as long as the longer of both effects', () => {
    const slow = { subdivision: 'quarter', bpm: 40 } as const;
    expect(getClipTailSeconds({}, slow)).toBe(0);
    const space = getClipTailSeconds({ space: 1 }, slow);
    const echo = getClipTailSeconds({ echo: 1 }, slow);
    expect(space).toBeGreaterThan(4);
    expect(echo).toBeGreaterThan(space);
    expect(getClipTailSeconds({ echo: 1, space: 1 }, slow)).toBe(echo);
  });
});
