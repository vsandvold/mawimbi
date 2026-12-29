// The notes and beats that the app would have found in the test projects. All
// of them are on a beat every half second, so expected times are easy to say.

import { type FoundInSound } from '../../src/features/notes/getEvents';
import { type Clip } from '../../src/features/tracks/clips';
import { type MelodyNote } from '../../src/features/transcription/MelodyExtractor';

export const DURATION_SECONDS = 180;
export const SOLO_PHRASES = 4;

const BEAT_S = 0.5;
/** The app adds this to every onset (`ONSET_LEAD_S`). */
const ONSET_LEAD_S = 0.013;
const CHORD_S = 2;
const NOTES_PER_PHRASE = 6;
/** From one phrase of the solo to the next, with a rest between them. */
const SOLO_PHRASE_S = 8;
const SOLO_START_S = 64;
const VOCAL_PHRASE_S = 32;

const SOLO_LINE = [64, 67, 69, 72, 71, 67];
const VOCAL_LINE = [60, 62, 64, 62, 60, 57];
const CHORDS = [
  [52, 56, 59],
  [57, 60, 64],
  [50, 54, 57],
  [55, 59, 62],
];

/** In seconds of the recording: 24 notes, 6 in each phrase. */
export const SOLO_NOTES = createLine(
  SOLO_LINE,
  Array.from(
    { length: SOLO_PHRASES },
    (_, i) => SOLO_START_S + i * SOLO_PHRASE_S,
  ),
);

const EVERY_BEAT = every(BEAT_S);

/** By track of the test projects. Nothing is known of any other. */
export const SOUNDS: Partial<Record<string, FoundInSound>> = {
  solo: withNotes(SOLO_NOTES),
  vocals: withNotes(createLine(VOCAL_LINE, every(VOCAL_PHRASE_S))),
  guitar: withNotes(createChords()),
  keyboard: withNotes(createChords()),
  bass: withNotes(EVERY_BEAT.map((time) => createNote(time, BEAT_S, 40))),
  drums: {
    ...withNotes([]),
    rhythm: {
      bpm: 120,
      confidence: 3,
      ticks: EVERY_BEAT,
      onsets: EVERY_BEAT.map(toOnset),
    },
  },
};

/** By track, in seconds of the recording: notes, chords and hits. */
export const NOTE_STARTS: Record<string, number[]> = Object.fromEntries(
  Object.entries(SOUNDS).map(([trackId, sound]) => [
    trackId,
    sound!.rhythm!.onsets.map((onset) => onset + ONSET_LEAD_S),
  ]),
);

const CUTS = SOLO_NOTES.map(({ startTime }) => startTime - 0.01);
const [, , THIRD, FOURTH, , SIXTH, SEVENTH] = CUTS;
const THIRTEENTH = CUTS[2 * NOTES_PER_PHRASE];

export const EDITED_SOLO: Clip[] = [
  { id: 'before', start: 0, offset: 0, length: THIRD },
  {
    id: 'third',
    start: THIRD,
    offset: THIRD,
    length: FOURTH - THIRD,
    gainDb: -6,
    semitones: 1,
  },
  { id: 'middle', start: FOURTH, offset: FOURTH, length: SIXTH - FOURTH },
  {
    id: 'after',
    start: SEVENTH,
    offset: SEVENTH,
    length: DURATION_SECONDS - SEVENTH,
  },
];

/** The second phrase has an echo. */
export const SOLO_WITH_ECHO: Clip[] = [
  { id: 'before', start: 0, offset: 0, length: SEVENTH },
  {
    id: 'second phrase',
    start: SEVENTH,
    offset: SEVENTH,
    length: THIRTEENTH - SEVENTH,
    echo: 50,
  },
  {
    id: 'after',
    start: THIRTEENTH,
    offset: THIRTEENTH,
    length: DURATION_SECONDS - THIRTEENTH,
  },
];

function every(seconds: number): number[] {
  const count = Math.floor(DURATION_SECONDS / seconds);
  return Array.from({ length: count }, (_, i) => i * seconds);
}

/** One note a beat, and the last of each phrase is held. */
function createLine(line: number[], starts: number[]): MelodyNote[] {
  return starts.flatMap((start) =>
    line
      .slice(0, NOTES_PER_PHRASE)
      .map((midi, i) =>
        createNote(
          start + i * BEAT_S,
          i === NOTES_PER_PHRASE - 1 ? 2 * BEAT_S : 0.9 * BEAT_S,
          midi,
        ),
      ),
  );
}

function createChords(): MelodyNote[] {
  return every(CHORD_S).flatMap((time, i) =>
    CHORDS[i % CHORDS.length].map((midi) =>
      createNote(time, 0.95 * CHORD_S, midi),
    ),
  );
}

function createNote(
  startTime: number,
  seconds: number,
  midiNote: number,
): MelodyNote {
  return { startTime, endTime: startTime + seconds, midiNote, confidence: 0.8 };
}

function withNotes(notes: MelodyNote[]): FoundInSound {
  const starts = [...new Set(notes.map(({ startTime }) => startTime))];
  return {
    melody: { notes, strictNotes: notes, timeResolution: 0.01 },
    // No beat to trust, which is why these tracks have no tempo.
    rhythm: { bpm: 0, confidence: 0, ticks: [], onsets: starts.map(toOnset) },
  };
}

function toOnset(time: number): number {
  return time - ONSET_LEAD_S;
}
