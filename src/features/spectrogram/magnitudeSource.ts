import { type MagnitudeFrame } from './AnalysisProcessor';
import {
  computeKernel,
  computeMagnitudes,
  type CQTKernel,
} from './CQTAnalyser';
import WorkletAnalyser from './WorkletAnalyser';

// Holds the longest kernel at every sample rate up to 96 kHz.
const FFT_SIZE = 16384;

/** What is being played right now, as the offline analysis would see it. */
export type MagnitudeSource = {
  readonly sampleRate: number;
  /** Every frame since the last call. */
  take: () => MagnitudeFrame[];
  dispose: () => void;
};

/**
 * Listens to a microphone. `context` must be the native audio context: nodes
 * of Tone's wrapper cannot be connected to a native worklet node.
 */
export async function createMagnitudeSource(
  stream: MediaStream,
  context: AudioContext,
): Promise<MagnitudeSource> {
  const microphone = context.createMediaStreamSource(stream);
  try {
    const worklet = new WorkletAnalyser(context);
    await worklet.initialize();
    microphone.connect(worklet.input);
    worklet.enableCQTAnalysis(context.sampleRate, { magnitudes: true });
    return {
      sampleRate: context.sampleRate,
      take: () => worklet.takeMagnitudes(),
      dispose: () => {
        worklet.disableCQTAnalysis();
        worklet.dispose();
        microphone.disconnect();
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[string-mode] No live analysis worklet: ${reason}`);
    return new AnalyserMagnitudes(microphone, context);
  }
}

/** The same on the main thread, for browsers without the worklet. */
class AnalyserMagnitudes implements MagnitudeSource {
  readonly sampleRate: number;

  private readonly analyser: AnalyserNode;
  private readonly kernel: CQTKernel;
  private readonly samples = new Float32Array(FFT_SIZE);
  private readonly halfWindow: number;
  private readonly startedAt: number;
  private nextFrame = 0;

  constructor(
    private readonly microphone: AudioNode,
    private readonly context: AudioContext,
  ) {
    this.sampleRate = context.sampleRate;
    this.kernel = computeKernel(this.sampleRate);
    const lengths = this.kernel.bins.map((bin) => bin.length);
    this.halfWindow = Math.ceil(Math.max(...lengths) / 2);
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = FFT_SIZE;
    microphone.connect(this.analyser);
    this.startedAt = context.currentTime;
  }

  // Frames that went by unseen repeat the newest one, so that time does not
  // shrink when the main thread is late.
  take(): MagnitudeFrame[] {
    const played =
      (this.context.currentTime - this.startedAt) * this.sampleRate;
    const due = Math.floor((played - this.halfWindow) / this.kernel.hopSize);
    if (due <= this.nextFrame) return [];
    this.analyser.getFloatTimeDomainData(this.samples);
    const magnitudes = new Float32Array(this.kernel.numberBins);
    const centre = FFT_SIZE - this.halfWindow;
    computeMagnitudes(this.samples, this.kernel, centre, magnitudes);
    const frames: MagnitudeFrame[] = [];
    while (this.nextFrame < due) {
      frames.push({ frame: this.nextFrame++, magnitudes });
    }
    return frames;
  }

  dispose(): void {
    this.microphone.disconnect();
  }
}
