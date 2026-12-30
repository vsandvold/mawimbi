// The events of a recording: what one hears as one thing and edits as one
// thing (spec 013, decision 0). They are worked out from what was found in the
// recording, never stored, so that a later version may find them differently.
//
// The settings were chosen by `npm run eval:notes`. Run it after a change.

import { type RhythmData } from '../rhythm/RhythmAnalyser';
import { ONSET_LEAD_S } from '../rhythm/findBeats';
import { OVERTONES } from './overtones';
import { type MelodyNote } from '../transcription/MelodyExtractor';
import { correctBeginnings, type Boundaries } from '../tracks/boundaries';
import { numberPhrases } from './phrases';
import { createOverlapFinder } from '../../shared/findOverlaps';

/** Times are seconds of the recording. */
export type NoteEvent = {
  start: number;
  /** Where it stops sounding, or where the next one begins. */
  end: number;
  /** MIDI, lowest first. Empty for a hit, or if no pitch was found. */
  pitches: number[];
  /** From 0. */
  phrase: number;
};

/** What to look for, by material. */
export type Material = 'line' | 'bass' | 'chords' | 'hits';

export type FoundSound = {
  /** Every note that was found, also doubtful ones. */
  notes: readonly MelodyNote[];
  /** For one line at a time. Absent for tracks stored before spec 013. */
  strictNotes?: readonly MelodyNote[];
  onsets: RhythmData['onsets'];
};

/**
 * Share of the time of all notes. In 18 guitar solos it is 0 to 0.60, with
 * double stops in some, and in 18 accompaniments 0.69 to 0.95.
 */
const CHORDS_SHARE = 0.65;
/**
 * Sure notes for each onset. In 12 drum loops it is 0 to 0.05, and in 93
 * recordings of pitched instruments and voices 0.39 to 2.49.
 */
const PITCHED_SHARE = 0.15;

type Beginnings = (sound: FoundSound) => number[];

/** What begins this close together was struck together. */
const TOGETHER_S = 0.05;
/** Two times that differ by less are the same, but for rounding. */
const SAME_TIME_S = 0.001;
/** Most notes shorter than this are not there. */
const MIN_NOTE_S = 0.1;
/** In one line, a doubtful note is mostly an overtone. */
const MIN_LINE_CONFIDENCE = 0.4;
/** What is this sure is a note, whatever the material. */
const SURE = 0.5;
/** The softer notes of a chord are less sure, and it needs only one. */
const MIN_CHORD_CONFIDENCE = 0.4;
/** A hit has no end of its own. This is how long it is shown at most. */
const HIT_S = 0.25;

/**
 * An onset detector hears bass and drums better than the note model does. For
 * voices it is the other way around: they glide from one note to the next.
 */
const FIND_BEGINNINGS: Record<Material, Beginnings> = {
  line: (sound) => lineNotes(sound).map((note) => note.startTime),
  bass: ({ onsets }) => attacks(onsets),
  chords: ({ notes }) =>
    together(sure(notes, MIN_CHORD_CONFIDENCE).map((note) => note.startTime)),
  hits: ({ onsets }) => attacks(onsets),
};

/** The notes that events get their pitches and ends from. */
const HEARD_NOTES: Record<
  Material,
  (sound: FoundSound) => readonly MelodyNote[]
> = {
  line: lineNotes,
  bass: ({ notes }) => notes,
  chords: ({ notes }) => sure(notes, MIN_CHORD_CONFIDENCE),
  hits: () => [],
};

export function findEvents(
  sound: FoundSound,
  material: Material,
  boundaries?: Boundaries,
): NoteEvent[] {
  const found = FIND_BEGINNINGS[material](sound);
  const findNotes = createOverlapFinder(
    HEARD_NOTES[material](sound),
    ({ startTime, endTime }) => ({ start: startTime, end: endTime }),
  );
  const describe = (start: number, next: number) => {
    const near = findNotes({ start: start - SAME_TIME_S, end: next });
    return describeEvent(near, material, start, next);
  };
  const beginnings = correctBeginnings(found, boundaries);
  const events = beginnings.map((start, i) => {
    const next = beginnings[i + 1] ?? Infinity;
    const event = describe(start, next);
    // What was joined to it sounds on after its own end.
    const last = found.findLast((time) => time > start && time < next);
    if (last === undefined) return event;
    const { end } = describe(last, next);
    return { ...event, end: Math.max(event.end, end) };
  });
  const phrases = numberPhrases(events);
  return events.map((event, i) => ({ ...event, phrase: phrases[i] }));
}

/** Whether hardly any of its attacks has a pitch. */
export function soundsUnpitched({ notes, onsets }: FoundSound): boolean {
  return sure(notes, SURE).length < PITCHED_SHARE * onsets.length;
}

/** Half of the notes are lower, or `null` without any. */
export function getMiddlePitch({ notes }: FoundSound): number | null {
  const pitches = sure(notes, SURE).map((note) => note.midiNote);
  return pitches.sort((a, b) => a - b)[pitches.length >> 1] ?? null;
}

/** Whether most of the time is filled by notes that were struck together. */
export function soundsInChords(notes: readonly MelodyNote[]): boolean {
  let all = 0;
  let inChords = 0;
  const heard = sure(notes, MIN_CHORD_CONFIDENCE);
  // Of the notes in order, only those from `first` on can be struck with it.
  let first = 0;
  for (const note of heard) {
    const length = note.endTime - note.startTime;
    all += length;
    while (note.startTime - heard[first].startTime > TOGETHER_S) first++;
    for (let i = first; i < heard.length; i++) {
      if (heard[i].startTime - note.startTime > TOGETHER_S) break;
      if (!isStruckWith(note, heard[i])) continue;
      inChords += length;
      break;
    }
  }
  return all > 0 && inChords / all >= CHORDS_SHARE;
}

/** Overtones do not count: they are found as notes, but nobody plays them. */
function isStruckWith(note: MelodyNote, other: MelodyNote): boolean {
  const interval = Math.abs(note.midiNote - other.midiNote);
  return (
    note !== other &&
    !OVERTONES.has(interval) &&
    Math.abs(note.startTime - other.startTime) <= TOGETHER_S
  );
}

/**
 * Pitches and end of the event that has the time from `start` to `next`. `near`
 * are the notes that sound then.
 */
function describeEvent(
  near: readonly MelodyNote[],
  material: Material,
  start: number,
  next: number,
): Omit<NoteEvent, 'phrase'> {
  const own = material === 'hits' ? [] : notesOf(near, material, start, next);
  const lastEnd = Math.max(...own.map((note) => note.endTime));
  return {
    start,
    end: Math.min(own.length > 0 ? lastEnd : start + HIT_S, next),
    pitches: [...new Set(own.map((note) => note.midiNote))].sort(
      (a, b) => a - b,
    ),
  };
}

/** Those that begin with it. After a split, those that go on. */
function notesOf(
  near: readonly MelodyNote[],
  material: Material,
  start: number,
  next: number,
): readonly MelodyNote[] {
  if (material === 'chords') {
    const begun = near.filter(
      ({ startTime }) =>
        startTime >= start - SAME_TIME_S && startTime < next - SAME_TIME_S,
    );
    return begun.length > 0
      ? begun
      : near.filter((note) => overlap(note, start, next) > 0);
  }
  if (material === 'line') {
    const main =
      near.find(({ startTime }) => isSameTime(startTime, start)) ??
      mostHeard(near, start, next);
    return main ? [main] : [];
  }
  const main = mostHeard(near, start, next);
  return main ? [main] : [];
}

/** The note that fills most of the time, the sure ones first. */
function mostHeard(
  notes: readonly MelodyNote[],
  start: number,
  next: number,
): MelodyNote | null {
  let main: MelodyNote | null = null;
  let most = 0;
  for (const note of notes) {
    const presence = overlap(note, start, next) * note.confidence;
    if (presence <= most) continue;
    main = note;
    most = presence;
  }
  return main;
}

function isSameTime(a: number, b: number): boolean {
  return Math.abs(a - b) < SAME_TIME_S;
}

function overlap(note: MelodyNote, start: number, next: number): number {
  return Math.min(note.endTime, next) - Math.max(note.startTime, start);
}

/** Without most of the notes that are not there. */
function sure(
  notes: readonly MelodyNote[],
  minConfidence: number,
): MelodyNote[] {
  return notes
    .filter(
      ({ startTime, endTime, confidence }) =>
        endTime - startTime >= MIN_NOTE_S && confidence >= minConfidence,
    )
    .sort((a, b) => a.startTime - b.startTime);
}

/** One note at a time. */
function lineNotes({ notes, strictNotes }: FoundSound): MelodyNote[] {
  return oneAtATime(
    strictNotes ? sure(strictNotes, MIN_LINE_CONFIDENCE) : sure(notes, SURE),
  );
}

/** Of two that begin together, the surer. */
function oneAtATime(notes: readonly MelodyNote[]): MelodyNote[] {
  const line: MelodyNote[] = [];
  for (const note of notes) {
    const before = line.at(-1);
    if (before && note.startTime - before.startTime < TOGETHER_S) {
      if (note.confidence > before.confidence) line[line.length - 1] = note;
    } else {
      line.push(note);
    }
  }
  return line;
}

function attacks(onsets: readonly number[]): number[] {
  return together(onsets.map((onset) => onset + ONSET_LEAD_S));
}

/** The first of each group. */
function together(times: readonly number[]): number[] {
  const firsts: number[] = [];
  for (const time of [...times].sort((a, b) => a - b)) {
    if (firsts.length === 0 || time - firsts.at(-1)! > TOGETHER_S) {
      firsts.push(time);
    }
  }
  return firsts;
}
