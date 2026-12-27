/**
 * Melody extraction using Spotify Basic Pitch — a lightweight neural network
 * for polyphonic, instrument-agnostic music transcription with pitch bend
 * detection.
 *
 * Replaces the previous essentia.js MELODIA algorithm (monophonic only).
 *
 * Pipeline:
 * 1. Resample mono audio to 22 050 Hz (Basic Pitch requirement)
 * 2. Run Basic Pitch model inference (TensorFlow.js)
 * 3. Decode frames + onsets into polyphonic note events, and once more, only
 *    the sure ones
 * 4. Enrich notes with pitch bend data from contour output
 * 5. Convert frame-based timing to seconds
 */

import {
  BasicPitch,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
} from '@spotify/basic-pitch';
import {
  decodeNotes,
  type DecodedNote,
  type DecodeOptions,
} from './decodeNotes';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MelodyNote = {
  startTime: number;
  endTime: number;
  midiNote: number;
  confidence: number;
  /** Per-frame pitch bend values in semitones (undefined if no bend). */
  pitchBends?: number[];
};

export type MelodyData = {
  /** All that was found, doubtful ones included. The picture shows these. */
  notes: MelodyNote[];
  /**
   * Fewer and longer ones, for a part with one note at a time: vibrato and
   * slides do not break them up. Absent in what was stored before spec 013.
   */
  strictNotes?: MelodyNote[];
  timeResolution: number;
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Basic Pitch model sample rate — audio must be resampled to this rate. */
const MODEL_SAMPLE_RATE = 22050;

/** Basic Pitch FFT hop size (from model constants). */
const FFT_HOP = 256;

/** Time resolution of the model output in seconds. */
const TIME_RESOLUTION = FFT_HOP / MODEL_SAMPLE_RATE;

/** The model hears the sound in windows of 2 s, 1.64 s apart. */
const WINDOW_STEP = 36164;

/** Silence that the library puts in front of the sound. */
const SILENCE_BEFORE = 3840;

/** TensorFlow.js joins at most this many windows at once on most devices. */
const JOINED_AT_ONCE = 16;

/** For the picture. At 11.6 ms per frame, 5 frames are 58 ms. */
const ALL_NOTES: DecodeOptions = { onsetThreshold: 0.5, minFrames: 5 };

/** Chosen by `npm run eval:notes`. */
const STRICT_NOTES: DecodeOptions = { onsetThreshold: 0.7, minFrames: 9 };

// ---------------------------------------------------------------------------
// Resampling
// ---------------------------------------------------------------------------

/**
 * Resamples a mono Float32Array from `sourceSampleRate` to `targetSampleRate`
 * using linear interpolation. Sufficient quality for neural network inference
 * where the model's own windowing dominates the frequency resolution.
 */
export function resampleLinear(
  input: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number,
): Float32Array {
  if (sourceSampleRate === targetSampleRate) return input;

  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.ceil(input.length / ratio);
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const lo = Math.floor(srcIndex);
    const hi = Math.min(lo + 1, input.length - 1);
    const frac = srcIndex - lo;
    output[i] = input[lo] * (1 - frac) + input[hi] * frac;
  }

  return output;
}

// ---------------------------------------------------------------------------
// Work around a failure in TensorFlow.js
// ---------------------------------------------------------------------------

/**
 * Adds silence where TensorFlow.js would fail with "Failed to compile fragment
 * shader": it joins the windows in groups, and cannot join a group of one.
 * Without this, one in 16 lengths above 26 s gave no notes at all.
 */
function avoidSingleWindow(signal: Float32Array): Float32Array {
  const windows = Math.ceil((signal.length + SILENCE_BEFORE) / WINDOW_STEP);
  let possible = windows;
  while (leavesOneAlone(possible)) possible++;
  if (possible === windows) return signal;

  const shortest = (possible - 1) * WINDOW_STEP - SILENCE_BEFORE + 1;
  const longer = new Float32Array(shortest);
  longer.set(signal);
  return longer;
}

/** The groups are joined in the same way as the windows. */
function leavesOneAlone(count: number): boolean {
  if (count <= JOINED_AT_ONCE) return false;
  if (count % JOINED_AT_ONCE === 1) return true;
  return leavesOneAlone(Math.ceil(count / JOINED_AT_ONCE));
}

// ---------------------------------------------------------------------------
// Model management
// ---------------------------------------------------------------------------

let basicPitchInstance: BasicPitch | null = null;

/**
 * Returns a lazily created BasicPitch instance. The TF.js model is loaded
 * on first use and cached for subsequent calls.
 *
 * The model path points to the TF.js model assets copied to the public
 * directory during project setup.
 */
function getBasicPitch(): BasicPitch {
  if (!basicPitchInstance) {
    const modelUrl = '/basic-pitch-model/model.json';
    basicPitchInstance = new BasicPitch(modelUrl);
  }
  return basicPitchInstance;
}

/**
 * Pre-loads the Basic Pitch TF.js model so it is ready when melody
 * extraction is first requested. Non-blocking — failures are logged
 * but do not prevent other features from working.
 */
export async function preWarmBasicPitch(): Promise<void> {
  try {
    const bp = getBasicPitch();
    await bp.model;
    console.debug('[melody] Basic Pitch model pre-warmed');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.warn(`[melody] Basic Pitch pre-warm failed: ${detail}`);
  }
}

/** Resets the cached instance. Intended for testing only. */
export function resetBasicPitch(): void {
  basicPitchInstance = null;
}

// ---------------------------------------------------------------------------
// Main extraction function
// ---------------------------------------------------------------------------

/**
 * Extracts melody from a mono audio signal using Spotify Basic Pitch.
 *
 * Basic Pitch is a polyphonic, instrument-agnostic neural network that
 * detects multiple simultaneous notes with pitch bend information.
 * The input is automatically resampled to 22 050 Hz as required by the model.
 */
export async function extractMelody(
  monoSignal: Float32Array,
  sampleRate: number,
): Promise<MelodyData> {
  const durationSeconds = monoSignal.length / sampleRate;
  console.debug(
    `[melody] Starting Basic Pitch extraction: ${monoSignal.length} samples, ${sampleRate} Hz, ${durationSeconds.toFixed(2)}s`,
  );

  // Resample to 22 050 Hz if needed
  const resampled = resampleLinear(monoSignal, sampleRate, MODEL_SAMPLE_RATE);
  console.debug(
    `[melody] Resampled ${monoSignal.length} → ${resampled.length} samples (${sampleRate} → ${MODEL_SAMPLE_RATE} Hz)`,
  );

  // Run Basic Pitch inference
  const bp = getBasicPitch();

  const allFrames: number[][] = [];
  const allOnsets: number[][] = [];
  const allContours: number[][] = [];

  await bp.evaluateModel(
    avoidSingleWindow(resampled),
    (frames, onsets, contours) => {
      allFrames.push(...frames);
      allOnsets.push(...onsets);
      allContours.push(...contours);
    },
    () => {
      // Progress callback required by BasicPitch API but not logged —
      // start/done/fail messages are sufficient.
    },
  );

  console.debug(
    `[melody] Basic Pitch inference complete: ${allFrames.length} frames`,
  );

  const framesOfSound = Math.ceil(resampled.length / FFT_HOP);
  const output = {
    frames: allFrames.slice(0, framesOfSound),
    onsets: allOnsets.slice(0, framesOfSound),
  };
  const notes = toMelodyNotes(
    addPitchBendsToNoteEvents(allContours, decodeNotes(output, ALL_NOTES)),
  );
  const strictNotes = toMelodyNotes(decodeNotes(output, STRICT_NOTES));

  console.log(
    `[melody] Extracted ${notes.length} notes from ${allFrames.length} frames (${durationSeconds.toFixed(2)}s audio)`,
  );

  return { notes, strictNotes, timeResolution: TIME_RESOLUTION };
}

/** Converts frames to seconds. */
function toMelodyNotes(noteEvents: DecodedNote[]): MelodyNote[] {
  return noteFramesToTime(noteEvents).map((n) => {
    const note: MelodyNote = {
      startTime: n.startTimeSeconds,
      endTime: n.startTimeSeconds + n.durationSeconds,
      midiNote: n.pitchMidi,
      confidence: n.amplitude,
    };
    if (n.pitchBends && n.pitchBends.length > 0) {
      note.pitchBends = n.pitchBends;
    }
    return note;
  });
}

// Exported for testing
export { MODEL_SAMPLE_RATE, TIME_RESOLUTION };
