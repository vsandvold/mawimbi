import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMagnitudeSource } from '../magnitudeSource';
import { findPeakBin } from './cqtTestHelpers';

const SAMPLE_RATE = 44100;
const HOP_SECONDS = 0.025;
const stream = {} as MediaStream;

describe('createMagnitudeSource', () => {
  const port = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    postMessage: vi.fn(),
  };

  beforeEach(() => {
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = port;
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('takes the frames of the worklet, and lets go of the microphone', async () => {
    const { context, microphone } = fakeContext();
    const source = await createMagnitudeSource(stream, context);
    const frame = { frame: 0, magnitudes: new Float32Array(1) };
    port.onmessage!({ data: { type: 'cqtMagnitudes', ...frame } });

    expect(source.sampleRate).toBe(SAMPLE_RATE);
    expect(source.take()).toMatchObject([frame]);
    source.dispose();
    expect(microphone.disconnect).toHaveBeenCalled();
  });

  it('works without a worklet, and loses no time when asked late', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { context, clock } = fakeContext({ hasWorklet: false });
    const source = await createMagnitudeSource(stream, context);
    expect(source.take()).toEqual([]);

    clock.currentTime = 0.2;
    const first = source.take();
    clock.currentTime = 1;
    const later = source.take();

    const all = [...first, ...later];
    expect(all.map(({ frame }) => frame)).toEqual(all.map((_, i) => i));
    expect(all.length * HOP_SECONDS).toBeCloseTo(0.95, 1); // 50 ms behind
    // A4 is 45 semitones above the lowest bin, two bins each.
    const peak = findPeakBin(later[0].magnitudes as unknown as Uint8Array);
    expect(peak).toBe(90);
  });
});

function fakeContext({ hasWorklet = true } = {}) {
  const microphone = { connect: vi.fn(), disconnect: vi.fn() };
  const clock = {
    sampleRate: SAMPLE_RATE,
    currentTime: 0,
    audioWorklet: hasWorklet ? { addModule: vi.fn() } : undefined,
    createMediaStreamSource: () => microphone,
    createAnalyser: () => ({
      getFloatTimeDomainData: (samples: Float32Array) =>
        samples.forEach((_, i) => {
          samples[i] = Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE);
        }),
    }),
  };
  return { context: clock as unknown as AudioContext, clock, microphone };
}
