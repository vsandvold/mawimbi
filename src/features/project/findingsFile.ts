// What was found out about a track, as a project file holds it: a JSON text
// and, for the picture, plain 32-bit numbers beside it.
//
// It saves minutes of analysis, but nothing depends on it. So what cannot be
// used is left out with a warning, and found again when the project opens.

import { type PerceptualFeatures } from '../analysis/perceptualFeatures';
import { type Findings } from '../storage/ProjectStorageService';
import { isObject } from './checkEdit';

/**
 * Raise it when an analysis finds something else, or something more, than
 * before. What older files hold is then found again.
 */
const FINDINGS_VERSION = 1;

type Series = Exclude<keyof PerceptualFeatures, 'hop' | 'count'>;

/** How many numbers each has per frame. In this order in the file. */
const VALUES_PER_FRAME: Record<Series, number> = {
  loudness: 1,
  pitch: 1,
  tonalness: 1,
  noisiness: 1,
  tristimulus: 3,
  sharpness: 1,
  regionMidi: 1,
  regionSpread: 1,
  attack: 1,
};
const SERIES = Object.keys(VALUES_PER_FRAME) as Series[];
const ALL_VALUES_PER_FRAME = SERIES.reduce(
  (sum, series) => sum + VALUES_PER_FRAME[series],
  0,
);

export type WrittenFindings = {
  text: string;
  picture: Uint8Array<ArrayBuffer> | null;
};

export function formatFindings(findings: Findings): WrittenFindings {
  const { percepts, ...rest } = findings;
  if (!percepts) return { text: toText(rest), picture: null };

  const { features, effectsParamsHash } = percepts;
  const { hop, count } = features;
  const values = new Float32Array(count * ALL_VALUES_PER_FRAME);
  let end = 0;
  for (const series of SERIES) {
    const length = count * VALUES_PER_FRAME[series];
    values.set(features[series].subarray(0, length), end);
    end += length;
  }
  return {
    text: toText({ ...rest, percepts: { effectsParamsHash, hop, count } }),
    picture: new Uint8Array(values.buffer),
  };
}

function toText(content: object): string {
  return JSON.stringify({ version: FINDINGS_VERSION, ...content });
}

/** Takes nothing for granted. `picture` is `null` if there is none. */
export function parseFindings(
  text: string,
  picture: ArrayBuffer | null,
): Findings {
  const content: unknown = JSON.parse(text);
  if (!isObject(content) || content.version !== FINDINGS_VERSION) return {};

  // Named one by one, so that a new store has to be added here.
  const parsed: Required<{ [Store in keyof Findings]: unknown }> = {
    percepts: parsePercepts(content.percepts, picture),
    melodies: isMelody(content.melodies) ? content.melodies : undefined,
    rhythms: isRhythm(content.rhythms) ? content.rhythms : undefined,
    transcriptions: isLyrics(content.transcriptions)
      ? content.transcriptions
      : undefined,
  };
  const findings: Record<string, unknown> = {};
  for (const [name, found] of Object.entries(parsed)) {
    if (found !== undefined) findings[name] = found;
    else if (content[name] !== undefined) {
      console.warn(`[project file] The ${name} of a track are damaged`);
    }
  }
  return findings as Findings;
}

function parsePercepts(
  percepts: unknown,
  picture: ArrayBuffer | null,
): Findings['percepts'] {
  if (!isObject(percepts) || !picture) return undefined;
  const { effectsParamsHash, hop, count } = percepts;
  const isUsable =
    typeof effectsParamsHash === 'string' &&
    isNumber(hop) &&
    hop > 0 &&
    Number.isSafeInteger(count) &&
    picture.byteLength ===
      (count as number) * ALL_VALUES_PER_FRAME * Float32Array.BYTES_PER_ELEMENT;
  if (!isUsable) return undefined;

  const frameCount = count as number;
  const values = new Float32Array(picture);
  const features = { hop, count: frameCount } as PerceptualFeatures;
  let end = 0;
  for (const series of SERIES) {
    const start = end;
    end += frameCount * VALUES_PER_FRAME[series];
    features[series] = values.slice(start, end);
    // Only a pitch can be missing.
    const isWhole =
      series === 'pitch' || features[series].every(Number.isFinite);
    if (!isWhole) return undefined;
  }
  return { features, effectsParamsHash };
}

function isMelody(melody: unknown): boolean {
  return (
    isObject(melody) &&
    isNumber(melody.timeResolution) &&
    isListOf(melody.notes, isNote) &&
    (melody.strictNotes === undefined || isListOf(melody.strictNotes, isNote))
  );
}

function isNote(note: unknown): boolean {
  return (
    isObject(note) &&
    [note.startTime, note.endTime, note.midiNote, note.confidence].every(
      isNumber,
    ) &&
    (note.pitchBends === undefined || isListOf(note.pitchBends, isNumber))
  );
}

function isRhythm(rhythm: unknown): boolean {
  return (
    isObject(rhythm) &&
    isNumber(rhythm.bpm) &&
    isNumber(rhythm.confidence) &&
    isListOf(rhythm.ticks, isNumber) &&
    isListOf(rhythm.onsets, isNumber)
  );
}

function isLyrics(lyrics: unknown): boolean {
  return (
    isObject(lyrics) &&
    typeof lyrics.language === 'string' &&
    isListOf(
      lyrics.segments,
      (segment) =>
        isTimedText(segment) &&
        isListOf((segment as { words?: unknown }).words, isTimedText),
    )
  );
}

function isTimedText(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.text === 'string' &&
    isNumber(value.start) &&
    isNumber(value.end)
  );
}

function isListOf(value: unknown, isItem: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.every(isItem);
}

function isNumber(value: unknown): value is number {
  return Number.isFinite(value);
}
