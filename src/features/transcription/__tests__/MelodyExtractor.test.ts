import { describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock @spotify/basic-pitch before importing the module under test
// ---------------------------------------------------------------------------

const mockEvaluateModel = vi.fn();
const mockModel = Promise.resolve({});

vi.mock('@spotify/basic-pitch', () => ({
  BasicPitch: vi.fn().mockImplementation(function () {
    return {
      evaluateModel: mockEvaluateModel,
      model: mockModel,
    };
  }),
  addPitchBendsToNoteEvents: vi.fn().mockImplementation((_, notes) =>
    notes.map(
      (
        n: Record<string, unknown>,
        i: number, // add pitch bends only to first note
      ) => ({
        ...n,
        pitchBends: i === 0 ? [0, 0.1, 0.2, 0.1, 0] : undefined,
      }),
    ),
  ),
  noteFramesToTime: vi.fn().mockReturnValue([
    {
      startTimeSeconds: 0.0,
      durationSeconds: 0.5,
      pitchMidi: 60,
      amplitude: 0.8,
      pitchBends: [0, 0.1, 0.2, 0.1, 0],
    },
    {
      startTimeSeconds: 0.7,
      durationSeconds: 0.35,
      pitchMidi: 64,
      amplitude: 0.7,
    },
  ]),
}));

const mockDecodeNotes = vi.fn<(output: unknown, options: unknown) => object[]>(
  () => [
    { startFrame: 0, durationFrames: 20, pitchMidi: 60, amplitude: 0.8 },
    { startFrame: 30, durationFrames: 15, pitchMidi: 64, amplitude: 0.7 },
  ],
);
vi.mock('../decodeNotes', () => ({
  decodeNotes: (output: unknown, options: unknown) =>
    mockDecodeNotes(output, options),
}));

import {
  extractMelody,
  resampleLinear,
  resetBasicPitch,
  MODEL_SAMPLE_RATE,
  TIME_RESOLUTION,
} from '../MelodyExtractor';
import { type DecodeOptions } from '../decodeNotes';

// ---------------------------------------------------------------------------
// resampleLinear
// ---------------------------------------------------------------------------

describe('resampleLinear', () => {
  it('returns the same array when sample rates match', () => {
    const input = new Float32Array([0.1, 0.2, 0.3]);
    const result = resampleLinear(input, 44100, 44100);
    expect(result).toBe(input);
  });

  it('downsamples from 44100 to 22050 (2:1 ratio)', () => {
    // 8 samples at 44100 → 4 samples at 22050
    const input = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7]);
    const result = resampleLinear(input, 44100, 22050);

    expect(result.length).toBe(4);
    // First sample should be input[0] = 0
    expect(result[0]).toBeCloseTo(0, 4);
    // Second sample at srcIndex=2 → input[2] = 2
    expect(result[1]).toBeCloseTo(2, 4);
  });

  it('upsamples from 22050 to 44100 (1:2 ratio)', () => {
    const input = new Float32Array([0, 1, 2, 3]);
    const result = resampleLinear(input, 22050, 44100);

    // 4 samples at 22050 → 8 samples at 44100
    expect(result.length).toBe(8);
    expect(result[0]).toBeCloseTo(0, 4);
    // Intermediate sample should interpolate between 0 and 1
    expect(result[1]).toBeCloseTo(0.5, 4);
    expect(result[2]).toBeCloseTo(1, 4);
  });

  it('preserves signal energy approximately', () => {
    // A sine-like signal
    const length = 1000;
    const input = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 44100);
    }

    const result = resampleLinear(input, 44100, 22050);
    expect(result.length).toBe(500);

    // RMS should be roughly preserved (within tolerance due to aliasing)
    const inputRms = Math.sqrt(
      input.reduce((sum, v) => sum + v * v, 0) / input.length,
    );
    const outputRms = Math.sqrt(
      result.reduce((sum, v) => sum + v * v, 0) / result.length,
    );
    expect(outputRms).toBeCloseTo(inputRms, 1);
  });

  it('handles single-sample input', () => {
    const input = new Float32Array([0.5]);
    const result = resampleLinear(input, 44100, 22050);
    expect(result.length).toBe(1);
    expect(result[0]).toBeCloseTo(0.5, 4);
  });
});

// ---------------------------------------------------------------------------
// extractMelody
// ---------------------------------------------------------------------------

describe('extractMelody', () => {
  const FRAME_SAMPLES = 256;

  beforeEach(() => {
    resetBasicPitch();
    vi.clearAllMocks();

    // Set up evaluateModel to call the onComplete callback with mock data
    mockEvaluateModel.mockImplementation(
      async (
        _audio: Float32Array,
        onComplete: (f: number[][], o: number[][], c: number[][]) => void,
        percentCallback: (p: number) => void,
      ) => {
        percentCallback(0);
        onComplete(
          [[0.5, 0.9, 0.1]], // frames
          [[0.1, 0.8, 0.0]], // onsets
          [[0.2, 0.7, 0.3]], // contours
        );
        percentCallback(1.0);
      },
    );
  });

  it('resamples audio to 22050 Hz before passing to BasicPitch', async () => {
    const signal = new Float32Array(44100); // 1 second at 44100 Hz
    await extractMelody(signal, 44100);

    // The resampled signal should be ~22050 samples
    const passedAudio = mockEvaluateModel.mock.calls[0][0];
    expect(passedAudio.length).toBe(22050);
  });

  it('passes audio directly when already at 22050 Hz', async () => {
    const signal = new Float32Array(22050); // 1 second at 22050 Hz
    await extractMelody(signal, MODEL_SAMPLE_RATE);

    const passedAudio = mockEvaluateModel.mock.calls[0][0];
    expect(passedAudio.length).toBe(22050);
  });

  it('returns MelodyData with notes and timeResolution', async () => {
    const signal = new Float32Array(44100);
    const result = await extractMelody(signal, 44100);

    expect(result.notes).toHaveLength(2);
    expect(result.timeResolution).toBeCloseTo(TIME_RESOLUTION, 6);
  });

  it('maps BasicPitch output to MelodyNote format', async () => {
    const signal = new Float32Array(44100);
    const result = await extractMelody(signal, 44100);

    const note = result.notes[0];
    expect(note.startTime).toBe(0.0);
    expect(note.endTime).toBe(0.5);
    expect(note.midiNote).toBe(60);
    expect(note.confidence).toBe(0.8);
  });

  it('includes pitch bends when present', async () => {
    const signal = new Float32Array(44100);
    const result = await extractMelody(signal, 44100);

    expect(result.notes[0].pitchBends).toEqual([0, 0.1, 0.2, 0.1, 0]);
    expect(result.notes[1].pitchBends).toBeUndefined();
  });

  it('accumulates frames across multiple onComplete callbacks', async () => {
    mockEvaluateModel.mockImplementation(
      async (
        _audio: Float32Array,
        onComplete: (f: number[][], o: number[][], c: number[][]) => void,
        percentCallback: (p: number) => void,
      ) => {
        percentCallback(0);
        // Simulate chunked output (two callback invocations)
        onComplete([[0.5, 0.9]], [[0.1, 0.8]], [[0.2, 0.7]]);
        percentCallback(0.5);
        onComplete([[0.3, 0.6]], [[0.4, 0.2]], [[0.1, 0.5]]);
        percentCallback(1.0);
      },
    );

    const signal = new Float32Array(44100);
    const result = await extractMelody(signal, 44100);

    expect(result.notes.length).toBeGreaterThan(0);
    const [output] = mockDecodeNotes.mock.calls[0];
    expect(output).toEqual({
      frames: [
        [0.5, 0.9],
        [0.3, 0.6],
      ],
      onsets: [
        [0.1, 0.8],
        [0.4, 0.2],
      ],
    });
  });

  // TensorFlow.js joins the model's windows 16 at a time and fails if one is
  // left alone. Seen in a real browser at exactly these lengths.
  it.each([
    { samples: 574_784, windows: 16, given: 574_784 },
    { samples: 574_785, windows: 17, given: 610_949 },
    { samples: 610_948, windows: 17, given: 610_949 },
    { samples: 610_949, windows: 18, given: 610_949 },
    { samples: 1_153_409, windows: 33, given: 1_189_573 },
    // 257 windows make 17 groups, and so do 272
    { samples: 9_254_145, windows: 257, given: 9_868_933 },
    { samples: 9_800_000, windows: 272, given: 9_868_933 },
  ])(
    'gives the model $given samples for $samples ($windows windows)',
    async ({ samples, given }) => {
      await extractMelody(new Float32Array(samples), MODEL_SAMPLE_RATE);

      expect(mockEvaluateModel.mock.calls[0][0]).toHaveLength(given);
    },
  );

  it('leaves out what the model hears in the added silence', async () => {
    const samples = 574_785;
    mockEvaluateModel.mockImplementation(
      async (
        signal: Float32Array,
        onComplete: (...args: unknown[]) => void,
      ) => {
        const frames = Array.from(
          { length: Math.floor(signal.length / FRAME_SAMPLES) },
          () => [0],
        );
        onComplete(frames, frames, frames);
      },
    );

    await extractMelody(new Float32Array(samples), MODEL_SAMPLE_RATE);

    const [output] = mockDecodeNotes.mock.calls[0] as [
      { frames: number[][]; onsets: number[][] },
      unknown,
    ];
    const framesOfSound = Math.ceil(samples / FRAME_SAMPLES);
    expect(output.frames).toHaveLength(framesOfSound);
    expect(output.onsets).toHaveLength(framesOfSound);
  });

  it('looks for the sure notes as well', async () => {
    const result = await extractMelody(new Float32Array(44100), 44100);

    expect(result.strictNotes).toHaveLength(2);
    const [[, all], [, strict]] = mockDecodeNotes.mock.calls as [
      unknown,
      DecodeOptions,
    ][];
    expect(strict.onsetThreshold).toBeGreaterThan(all.onsetThreshold);
    expect(strict.minFrames).toBeGreaterThan(all.minFrames);
  });
});
