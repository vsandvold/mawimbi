import {
  analyseCQT,
  BINS_PER_OCTAVE,
  computeKernel,
  computeNumberBins,
  HOP_SECONDS,
  MAX_KERNEL_HOPS,
  MIN_FREQUENCY,
  mixToMono,
  Q_FACTOR,
} from '../CQTAnalyser';
import { findPeakBin, sine } from './cqtTestHelpers';

const SAMPLE_RATE = 44100;

describe('computeNumberBins', () => {
  it('covers the audible range up to Nyquist', () => {
    const bins = computeNumberBins(SAMPLE_RATE);
    const nyquist = SAMPLE_RATE / 2;
    const maxFreq = MIN_FREQUENCY * 2 ** (bins / BINS_PER_OCTAVE);

    // Max frequency should not exceed Nyquist
    expect(maxFreq).toBeLessThanOrEqual(nyquist);

    // Adding one more bin would exceed Nyquist
    const nextFreq = MIN_FREQUENCY * 2 ** ((bins + 1) / BINS_PER_OCTAVE);
    expect(nextFreq).toBeGreaterThan(nyquist);
  });

  it('returns more bins for higher sample rates', () => {
    expect(computeNumberBins(48000)).toBeGreaterThan(
      computeNumberBins(SAMPLE_RATE),
    );
  });

  it('returns fewer bins for lower sample rates', () => {
    expect(computeNumberBins(22050)).toBeLessThan(
      computeNumberBins(SAMPLE_RATE),
    );
  });
});

describe('computeKernel', () => {
  it('produces the correct number of bins', () => {
    const kernel = computeKernel(SAMPLE_RATE);
    const expectedBins = computeNumberBins(SAMPLE_RATE);

    expect(kernel.numberBins).toBe(expectedBins);
    expect(kernel.bins).toHaveLength(expectedBins);
  });

  it('computes hop size from sample rate', () => {
    const kernel = computeKernel(SAMPLE_RATE);
    const expectedHop = Math.round(HOP_SECONDS * SAMPLE_RATE);

    expect(kernel.hopSize).toBe(expectedHop);
  });

  it('produces longer kernels for lower frequencies', () => {
    const kernel = computeKernel(SAMPLE_RATE);
    const lowBin = kernel.bins[0];
    const highBin = kernel.bins[kernel.numberBins - 1];

    expect(lowBin.length).toBeGreaterThan(highBin.length);
  });

  it('kernel length matches Q-factor formula capped at max kernel hops', () => {
    const kernel = computeKernel(SAMPLE_RATE);
    const maxKernelLength = kernel.hopSize * MAX_KERNEL_HOPS;

    for (let k = 0; k < kernel.numberBins; k++) {
      const freq = MIN_FREQUENCY * 2 ** (k / BINS_PER_OCTAVE);
      const uncappedLength = Math.ceil((Q_FACTOR * SAMPLE_RATE) / freq);
      const expectedLength = Math.min(uncappedLength, maxKernelLength);
      expect(kernel.bins[k].length).toBe(expectedLength);
      expect(kernel.bins[k].cosValues).toHaveLength(expectedLength);
      expect(kernel.bins[k].sinValues).toHaveLength(expectedLength);
    }
  });
});

describe('mixToMono', () => {
  it('returns the single channel unchanged for mono input', () => {
    const channel = new Float32Array([0.1, 0.2, 0.3]);
    const result = mixToMono([channel], 3);

    expect(result).toBe(channel);
  });

  it('averages two channels for stereo input', () => {
    const left = new Float32Array([1.0, 0.0, 0.5]);
    const right = new Float32Array([0.0, 1.0, 0.5]);
    const result = mixToMono([left, right], 3);

    expect(result[0]).toBeCloseTo(0.5);
    expect(result[1]).toBeCloseTo(0.5);
    expect(result[2]).toBeCloseTo(0.5);
  });

  it('averages three channels correctly', () => {
    const ch1 = new Float32Array([0.3, 0.6]);
    const ch2 = new Float32Array([0.6, 0.3]);
    const ch3 = new Float32Array([0.0, 0.0]);
    const result = mixToMono([ch1, ch2, ch3], 2);

    expect(result[0]).toBeCloseTo(0.3);
    expect(result[1]).toBeCloseTo(0.3);
  });
});

describe('analyseCQT', () => {
  const binOf = (frequencyHz: number) =>
    Math.round(BINS_PER_OCTAVE * Math.log2(frequencyHz / MIN_FREQUENCY));

  function analyse(channels: Float32Array[]): Float32Array[] {
    const frames: Float32Array[] = [];
    analyseCQT(channels, SAMPLE_RATE, channels[0].length, (magnitudes) =>
      frames.push(magnitudes.slice()),
    );
    return frames;
  }

  it('takes a frame of every bin at every hop', () => {
    const frames = analyse([sine(440, 0.1, SAMPLE_RATE)]);
    expect(frames).toHaveLength(0.1 / HOP_SECONDS);
    for (const frame of frames) {
      expect(frame).toHaveLength(computeNumberBins(SAMPLE_RATE));
    }
  });

  it('hears nothing in silence', () => {
    const frames = analyse([new Float32Array(SAMPLE_RATE / 10)]);
    expect(frames.flatMap((frame) => [...frame]).every((v) => v === 0)).toBe(
      true,
    );
  });

  // 200 Hz lies where kernels are capped, so its frequency is less certain.
  it.each([
    [440, 1],
    [200, 3],
  ])('finds a sine of %d Hz within %d bins', (frequencyHz, tolerance) => {
    const frames = analyse([sine(frequencyHz, 0.5, SAMPLE_RATE)]);
    const peak = findPeakBin(frames[Math.floor(frames.length / 2)]);
    expect(Math.abs(peak - binOf(frequencyHz))).toBeLessThanOrEqual(tolerance);
  });

  it('hears a sound that is in one channel only', () => {
    const left = sine(440, 0.1, SAMPLE_RATE);
    const [, frame] = analyse([left, new Float32Array(left.length)]);
    expect(Math.abs(findPeakBin(frame) - binOf(440))).toBeLessThanOrEqual(1);
  });
});

describe('temporal smearing', () => {
  it('caps kernel lengths, so that a transient stays one', () => {
    const kernel = computeKernel(SAMPLE_RATE);
    const hopSize = kernel.hopSize;

    // Without a kernel length cap, the lowest-frequency bin at 32.7 Hz has a
    // kernel of ~46,000 samples (~1 second), causing transients to smear
    // across ~40 frames.
    // Kernel lengths should be capped so no bin spreads beyond a few hops.
    const maxAllowedLength = hopSize * 4;

    for (const bin of kernel.bins) {
      expect(bin.length).toBeLessThanOrEqual(maxAllowedLength);
    }
  });
});
