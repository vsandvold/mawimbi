/**
 * Constant-Q Transform (CQT): what every analysis of the sound starts from.
 *
 * Produces log-frequency bins with constant Q-factor. Each frequency bin
 * has the same Δf/f ratio, giving uniform perceptual resolution across
 * the entire frequency range — no band-boundary artifacts.
 *
 * Uses a direct time-domain CQT with pre-computed kernels. The kernel
 * for each CQ bin is a windowed complex exponential whose length varies
 * with frequency: low-frequency bins use longer windows (better frequency
 * resolution), high-frequency bins use shorter windows (better temporal
 * resolution). This is the defining property of the CQT and what
 * distinguishes it from STFT-based approaches.
 *
 * Performance: kernel pre-computation runs once per sample rate. Per-frame
 * computation exploits the variable kernel lengths — high-frequency bins
 * are cheap because their kernels are short. A 10-second track at 44.1 kHz
 * typically analyses in < 1 second.
 */

// ---------------------------------------------------------------------------
// CQT parameters
// ---------------------------------------------------------------------------

const BINS_PER_OCTAVE = 24;
const MIN_FREQUENCY = 32.7; // C1 — lowest musically useful frequency

/**
 * Q-factor: ratio of center frequency to bandwidth for each CQ bin.
 * Higher Q means narrower bandwidth relative to frequency.
 * For 24 bins/octave: Q ≈ 34.1
 */
const Q_FACTOR = 1 / (2 ** (1 / BINS_PER_OCTAVE) - 1);

/** Seconds between two frames. */
const HOP_SECONDS = 0.025;

/**
 * Maximum kernel length as a multiple of the hop size. Without a cap, the
 * constant-Q formula gives kernel lengths up to ~46,000 samples (~1 second)
 * at the lowest frequency bin. A transient then smears across ~40 frames,
 * which blurs every attack. Capping at a few hops limits that and preserves
 * the CQT's log-frequency property at higher frequencies.
 */
const MAX_KERNEL_HOPS = 4;

// ---------------------------------------------------------------------------
// CQT kernel
// ---------------------------------------------------------------------------

type CQTBinKernel = {
  /** Cosine component of the windowed complex exponential. */
  cosValues: Float32Array;
  /** Sine component (negated for conjugate correlation). */
  sinValues: Float32Array;
  /** Number of samples in this kernel (varies per bin). */
  length: number;
};

type CQTKernel = {
  bins: CQTBinKernel[];
  numberBins: number;
  hopSize: number;
};

/**
 * Computes the number of CQ bins needed to cover the audible range.
 * Bins span from MIN_FREQUENCY up to (but not exceeding) Nyquist.
 */
function computeNumberBins(sampleRate: number): number {
  const nyquist = sampleRate / 2;
  return Math.floor(BINS_PER_OCTAVE * Math.log2(nyquist / MIN_FREQUENCY));
}

/**
 * Pre-computes the CQT kernel for a given sample rate.
 *
 * Each CQ bin k has center frequency f_k = minFreq × 2^(k/B) and a
 * Hann-windowed complex exponential kernel of length N_k = ⌈Q × sr / f_k⌉.
 * Low-frequency bins have long kernels (thousands of samples); high-
 * frequency bins have short kernels (tens of samples). The 1/N_k
 * normalisation ensures energy-independent magnitudes across bins.
 */
function computeKernel(sampleRate: number): CQTKernel {
  const numberBins = computeNumberBins(sampleRate);
  const hopSize = Math.round(HOP_SECONDS * sampleRate);
  const maxKernelLength = hopSize * MAX_KERNEL_HOPS;

  const bins: CQTBinKernel[] = new Array(numberBins);

  for (let k = 0; k < numberBins; k++) {
    const freq = MIN_FREQUENCY * 2 ** (k / BINS_PER_OCTAVE);
    const Nk = Math.min(
      Math.ceil((Q_FACTOR * sampleRate) / freq),
      maxKernelLength,
    );
    const norm = 1 / Nk;
    const angularFreq = (2 * Math.PI * freq) / sampleRate;

    const cosValues = new Float32Array(Nk);
    const sinValues = new Float32Array(Nk);

    for (let n = 0; n < Nk; n++) {
      // Hann window
      const window = 0.5 * (1 - Math.cos((2 * Math.PI * n) / Nk));
      const wn = window * norm;
      const phase = angularFreq * n;
      cosValues[n] = wn * Math.cos(phase);
      // Negated sin for conjugate correlation
      sinValues[n] = wn * -Math.sin(phase);
    }

    bins[k] = { cosValues, sinValues, length: Nk };
  }

  return { bins, numberBins, hopSize };
}

// ---------------------------------------------------------------------------
// Signal processing
// ---------------------------------------------------------------------------

/**
 * Mixes multi-channel audio to mono by averaging all channels.
 */
function mixToMono(channelData: Float32Array[], length: number): Float32Array {
  if (channelData.length === 1) {
    return channelData[0];
  }
  const mono = new Float32Array(length);
  const numChannels = channelData.length;
  const scale = 1 / numChannels;
  for (let ch = 0; ch < numChannels; ch++) {
    const channel = channelData[ch];
    for (let i = 0; i < length; i++) {
      mono[i] += channel[i] * scale;
    }
  }
  return mono;
}

// ---------------------------------------------------------------------------
// CQT analysis
// ---------------------------------------------------------------------------

/**
 * Linear magnitudes of one frame of `signal`, centred on sample `centre`.
 * Samples outside the signal count as silence.
 */
export function computeMagnitudes(
  signal: Float32Array,
  { bins }: CQTKernel,
  centre: number,
  magnitudes: Float32Array,
): void {
  for (let k = 0; k < bins.length; k++) {
    const { cosValues, sinValues, length } = bins[k];
    const start = centre - (length >> 1);
    const from = Math.max(0, -start);
    const to = Math.min(length, signal.length - start);

    let sumReal = 0;
    let sumImag = 0;
    for (let n = from; n < to; n++) {
      const sample = signal[start + n];
      sumReal += sample * cosValues[n];
      sumImag += sample * sinValues[n];
    }
    magnitudes[k] = Math.sqrt(sumReal * sumReal + sumImag * sumImag);
  }
}

/**
 * Runs the CQT over a whole track. The array passed to `onMagnitudes` is
 * reused for the next frame, so a caller that keeps it must copy it.
 */
export function analyseCQT(
  channelData: Float32Array[],
  sampleRate: number,
  length: number,
  onMagnitudes: (magnitudes: Float32Array) => void,
): void {
  for (const magnitudes of readCQT(channelData, sampleRate, length)) {
    onMagnitudes(magnitudes);
  }
}

/** The same, frame by frame, for a caller that does something in between. */
export function* readCQT(
  channelData: Float32Array[],
  sampleRate: number,
  length: number,
): Generator<Float32Array, void> {
  const kernel = computeKernel(sampleRate);
  const signal = mixToMono(channelData, length);
  const magnitudes = new Float32Array(kernel.numberBins);
  const frameCount = Math.floor(length / sampleRate / HOP_SECONDS);
  for (let f = 0; f < frameCount; f++) {
    computeMagnitudes(signal, kernel, (f + 1) * kernel.hopSize, magnitudes);
    yield magnitudes;
  }
}

export {
  BINS_PER_OCTAVE,
  MIN_FREQUENCY,
  Q_FACTOR,
  HOP_SECONDS,
  MAX_KERNEL_HOPS,
  computeNumberBins,
  computeKernel,
  mixToMono,
};
export type { CQTKernel, CQTBinKernel };
