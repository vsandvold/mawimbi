import { expect, it, vi } from 'vitest';
import {
  type AnalysisCommand,
  type MagnitudeFrame,
} from '../AnalysisProcessor';
import { analyseCQT, computeKernel } from '../CQTAnalyser';
import { sine } from './cqtTestHelpers';

// The module uses two globals of the audio thread as soon as it loads.
class FakeAudioWorkletProcessor {
  port = {
    onmessage: null as ((event: { data: AnalysisCommand }) => void) | null,
    postMessage: vi.fn<(message: MagnitudeFrame) => void>(),
  };
}
vi.stubGlobal('AudioWorkletProcessor', FakeAudioWorkletProcessor);
vi.stubGlobal('registerProcessor', vi.fn());
const { default: AnalysisProcessor } = await import('../AnalysisProcessor');

const SAMPLE_RATE = 44100;
const RENDER_QUANTUM = 128;
const LOW_NOTE_HZ = 46.25; // F#1, whose kernels are the longest there are

// Spec 010, milestone 7.
it('takes the same frames as the offline analysis, at the same centres', () => {
  const signal = lowNote();
  const offline: Float32Array[] = [];
  analyseCQT([signal], SAMPLE_RATE, signal.length, (magnitudes) =>
    offline.push(magnitudes.slice()),
  );

  const { processor, frames } = startProcessor();
  play(processor, signal);

  expect(frames().map(({ frame }) => frame)).toEqual(frames().map((_, i) => i));
  // They trail by half the longest kernel, 50 ms.
  expect(frames().length).toBeGreaterThanOrEqual(offline.length - 3);
  for (const { frame, magnitudes } of frames()) {
    if (frame >= offline.length) continue;
    magnitudes.forEach((value, bin) =>
      expect(value).toBeCloseTo(offline[frame][bin], 6),
    );
  }
});

it('waits for its kernel, and ends when it is told to', () => {
  const idle = new AnalysisProcessor();
  expect(idle.process([[new Float32Array(RENDER_QUANTUM)]])).toBe(true);

  const { processor, send } = startProcessor();
  expect(processor.process([[]])).toBe(true);
  send(null);
  expect(processor.process([[]])).toBe(false);
});

function startProcessor() {
  const processor = new AnalysisProcessor();
  const port = processor.port as unknown as FakeAudioWorkletProcessor['port'];
  const send = (data: AnalysisCommand) => port.onmessage!({ data });
  send(computeKernel(SAMPLE_RATE));
  const frames = () => port.postMessage.mock.calls.map(([frame]) => frame);
  return { processor, send, frames };
}

/** In the portions in which the audio thread delivers sound. */
function play(
  processor: InstanceType<typeof AnalysisProcessor>,
  signal: Float32Array,
): void {
  for (let at = 0; at < signal.length; at += RENDER_QUANTUM) {
    processor.process([[signal.subarray(at, at + RENDER_QUANTUM)]]);
  }
}

function lowNote(): Float32Array {
  const partials = [1, 2, 3].map((n) => sine(LOW_NOTE_HZ * n, 1, SAMPLE_RATE));
  return partials[0].map(
    (_, i) =>
      0.3 * partials[0][i] + 0.15 * partials[1][i] + 0.075 * partials[2][i],
  );
}
