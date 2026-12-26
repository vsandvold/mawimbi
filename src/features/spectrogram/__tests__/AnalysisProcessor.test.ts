import { vi } from 'vitest';
import {
  analyseCQTFromAudioBuffer,
  analyseCQTMagnitudes,
} from '../CQTAnalyser';
import LiveCQTAnalyser from '../LiveCQTAnalyser';
import { findPeakBin } from './cqtTestHelpers';

// The worklet processor extends the AudioWorkletProcessor global and calls
// registerProcessor() at module load time, neither of which exist in jsdom.
// Stub both before importing so the module evaluates the same way it would
// inside a real AudioWorklet scope.
class MockAudioWorkletProcessor {
  port = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    postMessage: vi.fn(),
  };
}
vi.stubGlobal('AudioWorkletProcessor', MockAudioWorkletProcessor);
vi.stubGlobal('registerProcessor', vi.fn());

const { default: AnalysisProcessor } = await import('../AnalysisProcessor');

const SAMPLE_RATE = 44100;
const TONE_FREQUENCY_HZ = 440;
const TONE_DURATION_S = 0.5;
const RENDER_QUANTUM = 128;

type CqtMessage = { type: 'cqtData'; bins: Uint8Array };

function isCqtMessage(msg: unknown): msg is CqtMessage {
  return (msg as { type?: string }).type === 'cqtData';
}

// TypeScript resolves `processor.port` to the real DOM `MessagePort` type
// (inherited from `AudioWorkletProcessor`), which has no `.mock` — cast to
// the mocked shape actually installed by MockAudioWorkletProcessor above.
function getPostMessageCalls(
  processor: InstanceType<typeof AnalysisProcessor>,
): unknown[] {
  const port = processor.port as unknown as {
    postMessage: ReturnType<typeof vi.fn>;
  };
  return port.postMessage.mock.calls.map((call) => call[0]);
}

function generateToneSamples(): Float32Array {
  const totalSamples = Math.ceil(TONE_DURATION_S * SAMPLE_RATE);
  const signal = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    signal[i] = Math.sin((2 * Math.PI * TONE_FREQUENCY_HZ * i) / SAMPLE_RATE);
  }
  return signal;
}

// Feeds `signal` into the processor's process() callback in real-time-quantum
// sized chunks, mirroring how the audio thread actually calls it.
function feedProcessor(
  processor: InstanceType<typeof AnalysisProcessor>,
  signal: Float32Array,
): void {
  for (let offset = 0; offset < signal.length; offset += RENDER_QUANTUM) {
    const chunk = signal.subarray(
      offset,
      Math.min(offset + RENDER_QUANTUM, signal.length),
    );
    processor.process([[chunk]]);
  }
}

describe('AnalysisProcessor', () => {
  it('computes CQT frames whose peak bin matches the offline CQT analyser within ±2 bins (12-TET guard)', () => {
    const processor = new AnalysisProcessor();
    const kernel = new LiveCQTAnalyser(SAMPLE_RATE).getSerializedKernel();

    processor.port.onmessage!({
      data: {
        type: 'configure',
        cqtAnalysis: true,
        cqtKernel: kernel,
      },
    } as MessageEvent);

    const signal = generateToneSamples();
    feedProcessor(processor, signal);

    const cqtMessages = getPostMessageCalls(processor).filter(isCqtMessage);
    expect(cqtMessages.length).toBeGreaterThan(0);
    const workletFrame = cqtMessages[cqtMessages.length - 1].bins;
    const workletPeakBin = findPeakBin(workletFrame);

    const offlineAudioBuffer = {
      numberOfChannels: 1,
      sampleRate: SAMPLE_RATE,
      length: signal.length,
      getChannelData: () => signal,
    } as unknown as AudioBuffer;
    const offlineData = analyseCQTFromAudioBuffer(offlineAudioBuffer);
    const offlineFrame =
      offlineData.frequencyFrames[offlineData.frequencyFrames.length - 1];
    const offlinePeakBin = findPeakBin(offlineFrame);

    expect(Math.abs(workletPeakBin - offlinePeakBin)).toBeLessThanOrEqual(2);
    expect(workletFrame[workletPeakBin]).toBeGreaterThan(0);
  });

  it('reports loudness independently of CQT analysis being enabled', () => {
    const processor = new AnalysisProcessor();

    const signal = generateToneSamples();
    feedProcessor(processor, signal);

    const loudnessMessages = getPostMessageCalls(processor).filter(
      (msg) => (msg as { type?: string }).type === 'loudness',
    );
    expect(loudnessMessages.length).toBeGreaterThan(0);
  });
});

// Spec 010, milestone 7: a live ribbon needs what the bytes cannot give.
describe('AnalysisProcessor magnitudes', () => {
  const LOW_NOTE_HZ = 46.25; // F#1, whose kernels are the longest there are
  const PARTIALS = [1, 0.5, 0.25];

  type MagnitudesMessage = {
    type: 'cqtMagnitudes';
    frame: number;
    magnitudes: Float32Array;
  };

  function runOver(signal: Float32Array, cqtMagnitudes: boolean) {
    const processor = new AnalysisProcessor();
    const cqtKernel = new LiveCQTAnalyser(SAMPLE_RATE).getSerializedKernel();
    processor.port.onmessage!({
      data: { type: 'configure', cqtAnalysis: true, cqtKernel, cqtMagnitudes },
    } as MessageEvent);
    feedProcessor(processor, signal);
    const messages = getPostMessageCalls(processor);
    return {
      bytes: messages.filter(isCqtMessage).map(({ bins }) => bins),
      magnitudes: messages.filter(
        (message): message is MagnitudesMessage =>
          (message as { type: string }).type === 'cqtMagnitudes',
      ),
    };
  }

  function lowNote(): Float32Array {
    return new Float32Array(SAMPLE_RATE).map((_, i) =>
      PARTIALS.reduce(
        (sum, level, h) =>
          sum +
          0.3 *
            level *
            Math.sin((2 * Math.PI * LOW_NOTE_HZ * (h + 1) * i) / SAMPLE_RATE),
        0,
      ),
    );
  }

  it('match the offline ones, frame by frame, at the same centres', () => {
    const signal = lowNote();
    const offline: Float32Array[] = [];
    analyseCQTMagnitudes([signal], SAMPLE_RATE, signal.length, (frame) =>
      offline.push(frame.slice()),
    );

    const { magnitudes } = runOver(signal, true);

    expect(magnitudes.map(({ frame }) => frame)).toEqual(
      magnitudes.map((_, i) => i),
    );
    // They trail by half the longest kernel, 50 ms.
    expect(magnitudes.length).toBeGreaterThanOrEqual(offline.length - 3);
    for (const { frame, magnitudes: live } of magnitudes) {
      if (frame >= offline.length) continue;
      live.forEach((value, bin) =>
        expect(value).toBeCloseTo(offline[frame][bin], 6),
      );
    }
  });

  it('leave the bytes as they are', () => {
    const signal = lowNote();
    const without = runOver(signal, false);
    const withThem = runOver(signal, true);
    expect(without.magnitudes).toHaveLength(0);
    expect(withThem.bytes).toEqual(without.bytes);
  });
});
