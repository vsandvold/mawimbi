import { type AnalysisCommand, type MagnitudeFrame } from './AnalysisProcessor';
// As a worker, or the build would ship the TypeScript source as it is.
import analysisProcessorUrl from './AnalysisProcessor?worker&url';
import {
  computeKernel,
  computeMagnitudes,
  type CQTKernel,
} from './CQTAnalyser';

// Holds the longest kernel at every sample rate up to 96 kHz.
const FFT_SIZE = 16384;
// Ten seconds. Frames pile up only while the tab is hidden, and then the
// oldest have left the screen anyway.
const MAX_QUEUED_FRAMES = 400;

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
    await context.audioWorklet.addModule(analysisProcessorUrl);
    return new WorkletMagnitudes(microphone, context);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[string-mode] No live analysis worklet: ${reason}`);
    return new AnalyserMagnitudes(microphone, context);
  }
}

// A million sines, and the same ones for every take.
const kernels = new Map<number, CQTKernel>();

function getKernel(sampleRate: number): CQTKernel {
  const kernel = kernels.get(sampleRate) ?? computeKernel(sampleRate);
  kernels.set(sampleRate, kernel);
  return kernel;
}

/** Computed on the audio thread, so that no frame is missed. */
class WorkletMagnitudes implements MagnitudeSource {
  readonly sampleRate: number;

  private readonly node: AudioWorkletNode;
  private queue: MagnitudeFrame[] = [];

  constructor(
    private readonly microphone: AudioNode,
    context: AudioContext,
  ) {
    this.sampleRate = context.sampleRate;
    this.node = new AudioWorkletNode(context, 'analysis-processor');
    this.node.port.onmessage = ({ data }: MessageEvent<MagnitudeFrame>) => {
      this.queue.push(data);
      if (this.queue.length > MAX_QUEUED_FRAMES) this.queue.shift();
    };
    microphone.connect(this.node);
    this.send(getKernel(this.sampleRate));
  }

  take(): MagnitudeFrame[] {
    const frames = this.queue;
    this.queue = [];
    return frames;
  }

  dispose(): void {
    this.send(null);
    this.node.port.onmessage = null;
    this.microphone.disconnect();
  }

  private send(command: AnalysisCommand): void {
    this.node.port.postMessage(command);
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
    this.kernel = getKernel(this.sampleRate);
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
