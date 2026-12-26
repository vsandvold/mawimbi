import { vi } from 'vitest';
import { type AnalysisCommand } from '../AnalysisProcessor';
import WorkletAnalyser from '../WorkletAnalyser';

// --- AudioWorkletNode mock ---

type MessageHandler = (event: MessageEvent) => void;

function createMockPort() {
  let onmessageHandler: MessageHandler | null = null;
  return {
    postMessage: vi.fn(),
    get onmessage() {
      return onmessageHandler;
    },
    set onmessage(handler: MessageHandler | null) {
      onmessageHandler = handler;
    },
    // Test helper: simulate a message from the processor
    _simulateMessage(data: unknown) {
      if (onmessageHandler) {
        onmessageHandler({ data } as MessageEvent);
      }
    },
  };
}

let mockPort: ReturnType<typeof createMockPort>;

function createMockAudioContext() {
  return {
    sampleRate: 44100,
    audioWorklet: {
      addModule: vi.fn().mockResolvedValue(undefined),
    },
  } as unknown as AudioContext;
}

const OriginalAudioWorkletNode = globalThis.AudioWorkletNode;

beforeEach(() => {
  mockPort = createMockPort();
  // Must be a regular function (not arrow) to support `new` in Vitest v4
  globalThis.AudioWorkletNode = vi.fn().mockImplementation(function () {
    return {
      port: mockPort,
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }) as unknown as typeof AudioWorkletNode;
});

afterEach(() => {
  globalThis.AudioWorkletNode = OriginalAudioWorkletNode;
});

describe('WorkletAnalyser', () => {
  describe('initialize', () => {
    it('loads the worklet module', async () => {
      const ctx = createMockAudioContext();
      const analyser = new WorkletAnalyser(ctx);

      await analyser.initialize();

      expect(ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    });

    it('is idempotent', async () => {
      const ctx = createMockAudioContext();
      const analyser = new WorkletAnalyser(ctx);

      await analyser.initialize();
      await analyser.initialize();

      expect(ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    });
  });

  describe('input', () => {
    it('returns an AudioWorkletNode', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());

      const node = analyser.input;

      expect(node).toBeDefined();
      expect(AudioWorkletNode).toHaveBeenCalledTimes(1);
    });

    it('reuses the same node on subsequent accesses', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());

      const first = analyser.input;
      const second = analyser.input;

      expect(first).toBe(second);
      expect(AudioWorkletNode).toHaveBeenCalledTimes(1);
    });

    it('sends initial smoothing configuration', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext(), 0.9);

      void analyser.input;

      expect(mockPort.postMessage).toHaveBeenCalledWith({
        type: 'configure',
        smoothing: 0.9,
      });
    });
  });

  describe('getLoudness', () => {
    it('returns 0 before any messages', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());

      expect(analyser.getLoudness()).toBe(0);
    });

    it('returns the power-curved RMS value after receiving a message', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input; // trigger node creation

      mockPort._simulateMessage({ type: 'loudness', rms: 0.5 });

      // Power curve: Math.pow(0.5, 0.6) ≈ 0.6598
      expect(analyser.getLoudness()).toBeCloseTo(Math.pow(0.5, 0.6), 4);
    });

    it('clamps negative RMS to zero', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input;

      mockPort._simulateMessage({ type: 'loudness', rms: -0.1 });

      expect(analyser.getLoudness()).toBe(0);
    });
  });

  describe('getRawRms', () => {
    it('returns the raw RMS without power curve', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input;

      mockPort._simulateMessage({ type: 'loudness', rms: 0.5 });

      expect(analyser.getRawRms()).toBe(0.5);
    });

    it('clamps negative values to zero', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input;

      mockPort._simulateMessage({ type: 'loudness', rms: -0.1 });

      expect(analyser.getRawRms()).toBe(0);
    });
  });

  describe('CQT analysis', () => {
    it('has default cqtBinCount of 0', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      expect(analyser.cqtBinCount).toBe(0);
    });

    describe('enableCQTAnalysis', () => {
      it('sends CQT kernel data to processor', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;

        analyser.enableCQTAnalysis(44100);

        // Should have sent a configure message with cqtAnalysis: true and kernel data
        const calls = mockPort.postMessage.mock.calls;
        const cqtCall = calls.find(
          (c: unknown[]) =>
            (c[0] as { cqtAnalysis?: boolean }).cqtAnalysis === true,
        );
        expect(cqtCall).toBeDefined();
        expect(
          (cqtCall![0] as { cqtKernel: { numberBins: number } }).cqtKernel
            .numberBins,
        ).toBeGreaterThan(0);
      });

      it('sets cqtBinCount', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;

        analyser.enableCQTAnalysis(44100);

        expect(analyser.cqtBinCount).toBeGreaterThan(0);
      });
    });

    describe('disableCQTAnalysis', () => {
      it('sends disable command to processor', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100);
        mockPort.postMessage.mockClear();

        analyser.disableCQTAnalysis();

        expect(mockPort.postMessage).toHaveBeenCalledWith({
          type: 'configure',
          cqtAnalysis: false,
        });
      });

      it('resets cqtBinCount to 0', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100);

        analyser.disableCQTAnalysis();

        expect(analyser.cqtBinCount).toBe(0);
      });
    });

    describe('takeMagnitudes', () => {
      const send = (frame: number) =>
        mockPort._simulateMessage({
          type: 'cqtMagnitudes',
          frame,
          magnitudes: new Float32Array(4),
        });
      const frames = (analyser: WorkletAnalyser) =>
        analyser.takeMagnitudes().map(({ frame }) => frame);

      it('hands out every frame once, in order', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100, { magnitudes: true });
        [0, 1, 2].forEach(send);
        expect(frames(analyser)).toEqual([0, 1, 2]);
        send(3);
        expect(frames(analyser)).toEqual([3]);
        expect(frames(analyser)).toEqual([]);
      });

      it('keeps the newest ones when nobody takes them', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100, { magnitudes: true });
        for (let frame = 0; frame < 5000; frame++) send(frame);
        const kept = frames(analyser);
        expect(kept.length).toBeLessThan(1000);
        expect(kept.at(-1)).toBe(4999);
      });

      it('asks the processor for them only when they are wanted', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100);
        analyser.enableCQTAnalysis(44100, { magnitudes: true });
        const wanted = mockPort.postMessage.mock.calls
          .map(([message]) => message as AnalysisCommand)
          .filter(({ cqtKernel }) => cqtKernel)
          .map(({ cqtMagnitudes }) => cqtMagnitudes);
        expect(wanted).toEqual([false, true]);
      });
    });

    describe('getCQTData', () => {
      it('returns false when CQT analysis is not enabled', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        const output = new Uint8Array(200);

        expect(analyser.getCQTData(output)).toBe(false);
      });

      it('returns true after enabling and receiving data', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100);

        const bins = new Uint8Array(analyser.cqtBinCount);
        bins[0] = 200;
        bins[1] = 150;
        mockPort._simulateMessage({ type: 'cqtData', bins });

        const output = new Uint8Array(analyser.cqtBinCount);
        expect(analyser.getCQTData(output)).toBe(true);
        expect(output[0]).toBe(200);
        expect(output[1]).toBe(150);
      });

      it('returns false after disabling CQT analysis', () => {
        const analyser = new WorkletAnalyser(createMockAudioContext());
        void analyser.input;
        analyser.enableCQTAnalysis(44100);
        analyser.disableCQTAnalysis();

        const output = new Uint8Array(200);
        expect(analyser.getCQTData(output)).toBe(false);
      });
    });
  });

  describe('dispose', () => {
    it('disconnects the node', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      const node = analyser.input;

      analyser.dispose();

      expect(
        (node as unknown as { disconnect: ReturnType<typeof vi.fn> })
          .disconnect,
      ).toHaveBeenCalled();
    });

    it('resets loudness to zero', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input;
      mockPort._simulateMessage({ type: 'loudness', rms: 0.8 });

      analyser.dispose();

      expect(analyser.getLoudness()).toBe(0);
    });

    it('clears CQT data', () => {
      const analyser = new WorkletAnalyser(createMockAudioContext());
      void analyser.input;
      analyser.enableCQTAnalysis(44100);

      analyser.dispose();

      const output = new Uint8Array(200);
      expect(analyser.getCQTData(output)).toBe(false);
      expect(analyser.cqtBinCount).toBe(0);
    });
  });
});
