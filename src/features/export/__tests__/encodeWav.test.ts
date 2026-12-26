import { expect, it } from 'vitest';
import { decodeWav } from '../../../../e2e/helpers/wavFile';
import encodeWav from '../encodeWav';

const encodeAndRead = (channels: number[][]) =>
  decodeWav(
    Buffer.from(
      encodeWav(
        channels.map((samples) => Float32Array.from(samples)),
        48000,
      ),
    ),
  );

it('writes a file that another reader understands', () => {
  const sides = [
    [0, 0.5, -0.5],
    [1, -1, 0.25],
  ];
  const file = encodeAndRead(sides);
  expect(file.sampleRate).toBe(48000);
  expect(file.channels).toHaveLength(2);
  sides.forEach((samples, side) => {
    expect(file.channels[side]).toHaveLength(samples.length);
    samples.forEach((sample, i) =>
      expect(file.channels[side][i]).toBeCloseTo(sample, 3),
    );
  });
});

it('clips what is beyond full scale instead of wrapping around', () => {
  const [side] = encodeAndRead([[1.5, -1.5]]).channels;
  expect(side[0]).toBeCloseTo(1, 3);
  expect(side[1]).toBeCloseTo(-1, 3);
});
