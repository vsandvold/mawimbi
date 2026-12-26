// melSpectrogram — essentia.js WASM mel spectrogram computation, with the
// parameters that Discogs-EffNet expects: 96 mel bands, frame=512, hop=256 at
// 16 kHz.

import { getEssentia } from './essentiaLoader';

// EffNet input dimensions: 128 time frames × 96 mel bands per patch
const PATCH_SIZE = 128;
const MEL_BANDS = 96;

const FRAME_SIZE = 512;
// Must match the MIN_AUDIO_DURATION_SECONDS calculation in
// InstrumentClassificationService, so that every sound it lets through has at
// least one patch: (128-1)*256 + 512 = 33,024 samples ≈ 2.07s.
const HOP_SIZE = 256;

/**
 * Computes mel spectrogram patches from mono 16 kHz audio.
 *
 * Returns an array of Float32Array patches, each containing
 * PATCH_SIZE × MEL_BANDS (128 × 96 = 12288) values. Any leftover frames that
 * don't fill a complete patch are discarded.
 */
export async function computeMelSpectrogram(
  monoAudio: Float32Array,
): Promise<Float32Array[]> {
  const essentia = await getEssentia();
  // The first frame is centred on the first sample. We cut them ourselves,
  // because essentia's FrameGenerator leaves silent frames out: a sparse sound
  // would lose its rhythm, or be too short for a single patch.
  const totalFrames = Math.ceil((monoAudio.length + FRAME_SIZE / 2) / HOP_SIZE);
  const patchCount = Math.floor(totalFrames / PATCH_SIZE);

  return Array.from({ length: patchCount }, (_, p) => {
    const patch = new Float32Array(PATCH_SIZE * MEL_BANDS);
    for (let f = 0; f < PATCH_SIZE; f++) {
      const centre = (p * PATCH_SIZE + f) * HOP_SIZE;
      const bands = computeMelBands(essentia, frameAt(monoAudio, centre));
      patch.set(bands, f * MEL_BANDS);
    }
    return patch;
  });
}

function frameAt(audio: Float32Array, centre: number): Float32Array {
  const frame = new Float32Array(FRAME_SIZE);
  const start = centre - FRAME_SIZE / 2;
  const from = Math.max(start, 0);
  frame.set(audio.subarray(from, start + FRAME_SIZE), from - start);
  return frame;
}

/** Already log-compressed, log10(1 + 10000 * x). */
function computeMelBands(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  essentia: any,
  frame: Float32Array,
): Float32Array {
  // Both vectors live in WASM memory, which nothing else frees.
  const input = essentia.arrayToVector(frame);
  const { bands } = essentia.TensorflowInputMusiCNN(input);
  const values = essentia.vectorToArray(bands);
  bands.delete();
  input.delete();
  return values;
}
