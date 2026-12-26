// The live CQT, on the audio thread, for the ribbon of a take that is being
// recorded (spec 010, M7). Same kernel and same times as the offline analysis.
//
// Main → processor: the kernel, which starts it, or null, which ends it.
// Processor → main: a `MagnitudeFrame` for every hop.

import { type CQTBinKernel, type CQTKernel } from './CQTAnalyser';

/**
 * Linear magnitudes of one CQT frame, equal to the offline analysis of the
 * same sound. Frame `n` is centred `(n + 1) × hopSize` samples into the stream.
 */
export type MagnitudeFrame = { frame: number; magnitudes: Float32Array };

export type AnalysisCommand = CQTKernel | null;

// One frame is computed over this many process() calls. A whole transform in
// one call could miss the audio deadline on a phone.
const SLICES = 4;

class AnalysisProcessor extends AudioWorkletProcessor {
  private kernel: CQTKernel | null = null;
  private isEnded = false;

  /** The last samples: enough to hold every window that is not done yet. */
  private ring = new Float32Array(0);
  private samplesWritten = 0;
  private halfWindow = 0;
  private sliceBudget = 0;

  // The frame in progress
  private frame = 0;
  private nextBin = 0;
  private magnitudes: Float32Array | null = null;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<AnalysisCommand>) => {
      if (data) this.start(data);
      else this.isEnded = true;
    };
  }

  /** The browser frees the processor once this returns false. */
  process(inputs: Float32Array[][]): boolean {
    if (this.isEnded) return false;
    const samples = inputs[0]?.[0];
    if (samples && this.kernel) {
      this.write(samples);
      this.advance(this.kernel);
    }
    return true;
  }

  private start(kernel: CQTKernel): void {
    const lengths = kernel.bins.map((bin) => bin.length);
    const longest = Math.max(...lengths);
    this.kernel = kernel;
    this.ring = new Float32Array(Math.max(longest * 2, kernel.hopSize * 4));
    this.halfWindow = Math.ceil(longest / 2);
    this.sliceBudget = lengths.reduce((sum, n) => sum + n, 0) / SLICES;
  }

  private write(samples: Float32Array): void {
    for (const sample of samples) {
      this.ring[this.samplesWritten % this.ring.length] = sample;
      this.samplesWritten++;
    }
  }

  // A frame waits until its whole window has been heard, half the longest
  // kernel, 50 ms. Cutting long kernels off would spoil the pitch of low notes.
  private advance({ bins, numberBins, hopSize }: CQTKernel): void {
    const centre = (this.frame + 1) * hopSize;
    if (this.samplesWritten < centre + this.halfWindow) return;

    this.magnitudes ??= new Float32Array(numberBins);
    let budget = this.sliceBudget;
    while (budget > 0 && this.nextBin < numberBins) {
      const bin = bins[this.nextBin];
      this.magnitudes[this.nextBin] = this.measure(bin, centre);
      budget -= bin.length;
      this.nextBin++;
    }
    if (this.nextBin < numberBins) return;

    const { frame, magnitudes } = this;
    const message: MagnitudeFrame = { frame, magnitudes };
    this.port.postMessage(message, [magnitudes.buffer]);
    this.magnitudes = null;
    this.frame++;
    this.nextBin = 0;
  }

  private measure(bin: CQTBinKernel, centre: number): number {
    const { cosValues, sinValues, length } = bin;
    const ringLength = this.ring.length;
    // The window may begin before the first sample.
    const start = centre - (length >> 1) + ringLength;
    let sumReal = 0;
    let sumImag = 0;
    for (let n = 0; n < length; n++) {
      const sample = this.ring[(start + n) % ringLength];
      sumReal += sample * cosValues[n];
      sumImag += sample * sinValues[n];
    }
    return Math.sqrt(sumReal * sumReal + sumImag * sumImag);
  }
}

registerProcessor('analysis-processor', AnalysisProcessor);

// For tests. In an AudioWorklet only the registration counts.
export default AnalysisProcessor;
