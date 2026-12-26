/**
 * Runs the real essentia. A mock of it once hid that its own way of cutting a
 * sound into frames leaves silent ones out. For the `__dirname` stub, see
 * `RhythmAnalyser.fixtures.test.ts`.
 */
import path from 'node:path';
import { computeMelSpectrogram } from '../melSpectrogram';
import { getEssentia } from '../essentiaLoader';

const SAMPLE_RATE = 16_000;
const MEL_BANDS = 96;
const PATCH_FRAMES = 128;
const HOP = 256;
/** `MIN_AUDIO_DURATION_SECONDS` of the service: shorter sounds never arrive. */
const SHORTEST_SECONDS = 2.1;

beforeAll(() => {
  (globalThis as { __dirname?: string }).__dirname = path.resolve(
    'node_modules/essentia.js/dist',
  );
});

function sound(seconds: number, at: (time: number) => number): Float32Array {
  return Float32Array.from({ length: seconds * SAMPLE_RATE }, (_, i) =>
    at(i / SAMPLE_RATE),
  );
}

const tone = (frequency: number) => (time: number) =>
  0.3 * Math.sin(2 * Math.PI * frequency * time);

const frameOf = (patch: Float32Array, frame: number) =>
  Array.from(patch.slice(frame * MEL_BANDS, (frame + 1) * MEL_BANDS));

const loudestBand = (frame: number[]) => frame.indexOf(Math.max(...frame));

describe('computeMelSpectrogram', () => {
  it('returns patches of 128 frames x 96 mel bands, without the rest', async () => {
    const seconds = (2.5 * PATCH_FRAMES * HOP) / SAMPLE_RATE;
    const patches = await computeMelSpectrogram(sound(seconds, tone(440)));
    expect(patches.map((patch) => patch.length)).toEqual([
      PATCH_FRAMES * MEL_BANDS,
      PATCH_FRAMES * MEL_BANDS,
    ]);
  });

  it('finds a higher tone in a higher band', async () => {
    const [low] = await computeMelSpectrogram(sound(3, tone(440)));
    const [high] = await computeMelSpectrogram(sound(3, tone(2000)));
    expect(loudestBand(frameOf(high, 60))).toBeGreaterThan(
      loudestBand(frameOf(low, 60)) + 10,
    );
  });

  it('compresses only once', async () => {
    const loud = sound(3, tone(440));
    const [patch] = await computeMelSpectrogram(loud);
    const [quiet] = await computeMelSpectrogram(loud.map((x) => x / 10));
    // A tenth of the level is a hundredth of the energy, two units of log10.
    const difference = Math.max(...patch) - Math.max(...quiet);
    expect(difference).toBeCloseTo(2, 1);
  });

  it('keeps silent frames, so that a sparse sound is long enough', async () => {
    const beeps = sound(10, (time) => (time % 1 < 0.1 ? tone(440)(time) : 0));
    const patches = await computeMelSpectrogram(beeps);
    expect(patches).toHaveLength(4);
    const framesPerSecond = SAMPLE_RATE / HOP;
    const level = (time: number) =>
      Math.max(...frameOf(patches[0], Math.round(time * framesPerSecond)));
    expect(level(1.05)).toBeGreaterThan(1);
    expect(level(1.5)).toBe(0);
  });

  it('has a patch for the shortest sound that is classified', async () => {
    const shortest = sound(SHORTEST_SECONDS, tone(440));
    expect(await computeMelSpectrogram(shortest)).toHaveLength(1);
  });

  it('returns nothing for a sound shorter than one patch', async () => {
    expect(await computeMelSpectrogram(sound(1, tone(440)))).toEqual([]);
  });

  it('frees what it allocates', async () => {
    const essentia = await getEssentia();
    const alive: Set<object> = new Set();
    const track = (vector: { delete: () => void }) => {
      const free = vector.delete.bind(vector);
      vector.delete = () => {
        alive.delete(vector);
        free();
      };
      alive.add(vector);
      return vector;
    };
    const { arrayToVector, TensorflowInputMusiCNN } = essentia;
    vi.spyOn(essentia, 'arrayToVector').mockImplementation((array) =>
      track(arrayToVector.call(essentia, array)),
    );
    const extract = vi
      .spyOn(essentia, 'TensorflowInputMusiCNN')
      .mockImplementation((frame) => {
        const { bands } = TensorflowInputMusiCNN.call(essentia, frame);
        return { bands: track(bands) };
      });
    await computeMelSpectrogram(sound(3, tone(440)));
    expect(extract).toHaveBeenCalled();
    expect(alive.size).toBe(0);
    vi.restoreAllMocks();
  });
});
