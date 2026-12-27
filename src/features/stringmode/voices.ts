// Which pitch a track's ribbons follow, and how many ribbons it needs.
//
// A single line follows the sieve: it keeps vibrato, slides and intonation,
// and it does not depend on the transcription. Only chords need the notes,
// because the sieve hears one pitch at a time. Then there is one line per
// simultaneous note, highest first: listeners follow the top voice most
// readily, so it takes the main ribbon and the others are quieter companions.

import {
  buildFlowLine,
  REST_MIDI,
  type FlowLine,
  type LineOptions,
} from './flowLine';
import { type PerceptualFeatures } from './perceptualFeatures';

/** The parts of a `MelodyNote` that matter here. */
export type NoteLike = {
  startTime: number;
  endTime: number;
  midiNote: number;
  confidence?: number;
  /** Basic Pitch's raw bends: contour bins, one per model frame. */
  pitchBends?: number[];
};

export const MAX_VOICES = 4;

/** Basic Pitch has three contour bins per semitone, not one. */
const BEND_BINS_PER_SEMITONE = 3;
/** The bin that a steady, in-tune note reads. It is 1, not 0. */
const IN_TUNE_BIN = 1;
/** A larger bend has jumped to the contour of another note. */
const MAX_BEND = 1;

/** Basic Pitch splits a ringing note when another one starts. */
const SPLIT_GAP_S = 0.06;
/** Semitones from a note up to its 2nd to 8th partials. */
export const OVERTONES = new Set([12, 19, 24, 28, 31, 34, 36]);
/** An overtone is much less sure than the note that causes it. */
const OVERTONE_CONFIDENCE = 0.7;
/** Notes that start this close together were struck together. */
const TOGETHER_S = 0.05;
/** Share of note time struck together that makes a part chordal. */
const CHORDAL_SHARE = 0.2;
/** Semitones within which the sieve is hearing this note. */
const SAME_NOTE = 1;

/** Gain of the n-th voice below the top one. */
export function voiceGain(index: number): number {
  return index === 0 ? 1 : 0.5;
}

/** The notes of a track that is played `semitones` higher or lower. */
export function transposeNotes(
  notes: readonly NoteLike[],
  semitones: number,
): readonly NoteLike[] {
  if (semitones === 0) return notes;
  return notes.map((note) => ({
    ...note,
    midiNote: note.midiNote + semitones,
  }));
}

/** MIDI pitch of a note at a time, bend included. */
export function notePitchAt(note: NoteLike, time: number): number {
  const bends = note.pitchBends;
  if (!bends?.length) return note.midiNote;
  const along = (time - note.startTime) / (note.endTime - note.startTime);
  const i = Math.floor(along * bends.length);
  const bin = bends[Math.min(bends.length - 1, Math.max(0, i))];
  const bend = (bin - IN_TUNE_BIN) / BEND_BINS_PER_SEMITONE;
  return note.midiNote + (Math.abs(bend) <= MAX_BEND ? bend : 0);
}

/** Notes that were split while they rang, as one note again. */
function joinSplits(notes: readonly NoteLike[]): NoteLike[] {
  const latest = new Map<number, NoteLike>();
  const joined: NoteLike[] = [];
  for (const note of [...notes].sort((a, b) => a.startTime - b.startTime)) {
    const before = latest.get(note.midiNote);
    if (before && note.startTime - before.endTime <= SPLIT_GAP_S) {
      before.endTime = Math.max(before.endTime, note.endTime);
      before.confidence = Math.max(confidence(before), confidence(note));
      before.pitchBends =
        before.pitchBends && note.pitchBends
          ? [...before.pitchBends, ...note.pitchBends]
          : undefined;
      continue;
    }
    const copy = { ...note };
    latest.set(note.midiNote, copy);
    joined.push(copy);
  }
  return joined;
}

function confidence(note: NoteLike): number {
  return note.confidence ?? 1;
}

/** Drops notes that are only the partials of a surer note below. */
export function withoutOvertones(notes: readonly NoteLike[]): NoteLike[] {
  return notes.filter((note) => {
    const half = 0.5 * (note.endTime - note.startTime);
    return !notes.some(
      (below) =>
        OVERTONES.has(note.midiNote - below.midiNote) &&
        confidence(note) < OVERTONE_CONFIDENCE * confidence(below) &&
        Math.min(note.endTime, below.endTime) -
          Math.max(note.startTime, below.startTime) >
          half,
    );
  });
}

/**
 * Whether a part plays chords. Notes that merely ring into each other, as in
 * a plucked arpeggio, do not count: only those struck together.
 */
export function isChordal(notes: readonly NoteLike[]): boolean {
  return strikesTogether(withoutOvertones(joinSplits(notes)));
}

function strikesTogether(notes: readonly NoteLike[]): boolean {
  let all = 0;
  let together = 0;
  for (const note of notes) {
    const length = note.endTime - note.startTime;
    all += length;
    const struck = notes.some(
      (other) =>
        other !== note &&
        Math.abs(other.startTime - note.startTime) <= TOGETHER_S,
    );
    if (struck) together += length;
  }
  return all > 0 && together / all >= CHORDAL_SHARE;
}

/**
 * The ribbons of one pitched track, main voice first. Without notes, or while
 * they are still being transcribed, it is one line from the sieve.
 */
export function buildVoiceLines(
  features: PerceptualFeatures,
  transcribed: readonly NoteLike[],
  projectPeak: number,
  options: LineOptions,
): FlowLine[] {
  const notes = withoutOvertones(joinSplits(transcribed));
  if (!strikesTogether(notes)) {
    return [buildFlowLine(features, projectPeak, options)];
  }

  const { hop, count } = features;
  const sounding: number[][] = Array.from({ length: count }, () => []);
  for (const note of notes) {
    const from = Math.max(0, Math.ceil(note.startTime / hop) - 1);
    for (let i = from; i < count && (i + 1) * hop < note.endTime; i++) {
      sounding[i].push(notePitchAt(note, (i + 1) * hop));
    }
  }
  const pitches = Array.from({ length: MAX_VOICES }, () =>
    new Float32Array(count).fill(Number.NaN),
  );
  let used = 0;
  sounding.forEach((active, i) => {
    active.sort((a, b) => b - a);
    const voices = Math.min(MAX_VOICES, active.length);
    used = Math.max(used, voices);
    for (let v = 0; v < voices; v++) pitches[v][i] = active[v];
    // One note alone: the sieve hears it in finer detail.
    const heard = features.pitch[i];
    if (active.length === 1 && Math.abs(heard - active[0]) <= SAME_NOTE) {
      pitches[0][i] = heard;
    }
  });
  const tonalness = new Float32Array(count).fill(1);
  // One fundamental cannot explain a chord, so "upper partials" are really
  // other notes. Counting them would call every soft chord rough.
  const tristimulus = Float32Array.from(features.tristimulus);
  for (let i = 0; i < count; i++) {
    if (Number.isFinite(pitches[1][i])) tristimulus[i * 3 + 2] = 0;
  }
  const chord = { ...features, tonalness, tristimulus };
  const top = pitches[0].map((p) => (Number.isFinite(p) ? p : REST_MIDI));
  return pitches
    .slice(0, used)
    .map((pitch) =>
      buildFlowLine({ ...chord, pitch }, projectPeak, options, top),
    );
}
