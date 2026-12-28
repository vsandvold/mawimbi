import { describe, expect, it } from 'vitest';
import { type TrackAnalysis } from '../../analysis/TrackAnalysisCache';
import { ONSET_LEAD_S } from '../../rhythm/findBeats';
import { type Track } from '../../tracks/types';
import { type MelodyNote } from '../../transcription/MelodyExtractor';
import {
  joinToPrevious,
  NO_CORRECTIONS,
  splitAt,
} from '../../tracks/boundaries';
import { getEvents, getEventUnit } from '../getEvents';

const CHORD = [60, 64, 67];

const createTrack = (settings: Partial<Track> = {}): Track => ({
  trackId: 'track',
  color: { r: 0, g: 0, b: 0 },
  fileName: 'track.wav',
  index: 0,
  startTime: 5,
  ...settings,
});

const note = (
  startTime: number,
  endTime: number,
  midiNote: number,
  confidence = 0.8,
): MelodyNote => ({ startTime, endTime, midiNote, confidence });

const createAnalysis = (
  notes: MelodyNote[],
  { strictNotes, attacks }: { strictNotes?: MelodyNote[]; attacks?: number[] },
) =>
  ({
    melody: { notes, strictNotes, timeResolution: 0.01 },
    rhythm: {
      bpm: 0,
      confidence: 0,
      ticks: [],
      onsets: (attacks ?? notes.map((n) => n.startTime)).map(
        (time) => time - ONSET_LEAD_S,
      ),
    },
  }) as unknown as TrackAnalysis;

const lineOf = (...pitches: number[]) =>
  pitches.map((midi, i) => note(i * 0.5, i * 0.5 + 0.45, midi));
const chordsAt = (...times: number[]) =>
  times.flatMap((time) => CHORD.map((midi) => note(time, time + 0.9, midi)));

const starts = (track: Track, analysis: TrackAnalysis) =>
  getEvents(track, analysis)!.map(({ start }) => Number(start.toFixed(3)));

describe('getEvents', () => {
  it('knows nothing until notes and onsets are found', () => {
    const { melody, rhythm } = createAnalysis(lineOf(60, 62), {});
    expect(getEvents(createTrack(), undefined)).toBeNull();
    expect(getEvents(createTrack(), { melody } as TrackAnalysis)).toBeNull();
    expect(getEvents(createTrack(), { rhythm } as TrackAnalysis)).toBeNull();
    expect(getEventUnit(createTrack(), undefined)).toBeNull();
  });

  it('is empty for silence', () => {
    expect(getEvents(createTrack(), createAnalysis([], {}))).toEqual([]);
  });

  it('gives each note of a line, in seconds of the recording', () => {
    const events = getEvents(
      createTrack(),
      createAnalysis(lineOf(60, 62, 64), {}),
    );
    expect(events).toEqual([
      { start: 0, end: 0.45, pitches: [60], phrase: 0 },
      { start: 0.5, end: 0.95, pitches: [62], phrase: 0 },
      { start: 1, end: 1.45, pitches: [64], phrase: 0 },
    ]);
  });

  it('ends a note where the next one begins', () => {
    const notes = [note(0, 0.9, 60), note(0.5, 1, 62)];
    const [first] = getEvents(createTrack(), createAnalysis(notes, {}))!;
    expect(first.end).toBe(0.5);
  });

  it('leaves out short and doubtful notes, and overtones', () => {
    const notes = [
      ...lineOf(60, 62),
      note(0.2, 0.25, 65),
      note(0.3, 0.45, 67, 0.2),
      note(0.51, 0.9, 74, 0.6),
    ];
    expect(starts(createTrack(), createAnalysis(notes, {}))).toEqual([0, 0.5]);
  });

  it('prefers the strict notes for a line', () => {
    const notes = [note(0, 0.4, 60), note(0.4, 0.9, 60)];
    const strictNotes = [note(0, 0.9, 60)];
    const analysis = createAnalysis(notes, { strictNotes });
    expect(starts(createTrack(), analysis)).toEqual([0]);
  });

  it('takes the beginnings of a bass from the onsets', () => {
    const notes = [note(0.06, 0.5, 33), note(0.57, 1, 35)];
    const analysis = createAnalysis(notes, { attacks: [0, 0.5] });
    const expected = [
      { start: 0, pitches: [33] },
      { start: 0.5, pitches: [35] },
    ];
    const bass = createTrack({ instrument: 'bass' });
    expect(getEvents(bass, analysis)).toMatchObject(expected);
    // Also if it was not recognised
    const guitar = createTrack({ instrument: 'guitar' });
    expect(getEvents(guitar, analysis)).toMatchObject(expected);
    // But a low voice is no bass.
    const vocals = createTrack({ instrument: 'vocals' });
    expect(starts(vocals, analysis)).toEqual([0.06, 0.57]);
  });

  it('has one event for all that is struck together', () => {
    const notes = chordsAt(0, 1).map((n, i) => ({
      ...n,
      startTime: n.startTime + (i % CHORD.length) * 0.02,
    }));
    const events = getEvents(createTrack(), createAnalysis(notes, {}))!;
    expect(events).toMatchObject([
      { start: 0, pitches: CHORD },
      { start: 1, pitches: CHORD },
    ]);
  });

  it('has one event for each hit', () => {
    const analysis = createAnalysis([], { attacks: [0.1, 0.12, 0.6, 1.1] });
    const events = getEvents(createTrack(), analysis)!;
    expect(starts(createTrack(), analysis)).toEqual([0.1, 0.6, 1.1]);
    expect(events.every(({ pitches }) => pitches.length === 0)).toBe(true);
  });
});

describe('getEventUnit', () => {
  const line = createAnalysis(lineOf(60, 62, 64, 65), {});
  const chords = createAnalysis(chordsAt(0, 1, 2), {});
  const hits = createAnalysis([], { attacks: [0, 0.5, 1] });

  it('goes by the sound, whatever instrument was recognised', () => {
    for (const instrument of [undefined, 'vocals', 'drums'] as const) {
      const track = createTrack({ instrument });
      expect(getEventUnit(track, line)).toBe('note');
      expect(getEventUnit(track, chords)).toBe('chord');
      expect(getEventUnit(track, hits)).toBe('hit');
    }
  });

  it('does not take overtones for chords', () => {
    const notes = lineOf(60, 62, 64).flatMap((n) => [
      n,
      { ...n, midiNote: n.midiNote + 12 },
    ]);
    expect(getEventUnit(createTrack(), createAnalysis(notes, {}))).toBe('note');
  });

  it('does as the user says', () => {
    const note = createTrack({ unit: 'note' });
    expect(getEventUnit(note, chords)).toBe('note');
    expect(getEvents(note, chords)![0].pitches).toHaveLength(1);
    const chord = createTrack({ unit: 'chord' });
    expect(getEvents(chord, line)).toHaveLength(4);
    const hit = createTrack({ unit: 'hit' });
    expect(getEvents(hit, line)![0].pitches).toEqual([]);
  });
});

describe('phrases', () => {
  const phrasesOf = (times: [start: number, end: number][]) => {
    const notes = times.map(([start, end], i) => note(start, end, 60 + i));
    return getEvents(createTrack(), createAnalysis(notes, {}))!.map(
      ({ phrase }) => phrase,
    );
  };

  it('end at a pause', () => {
    const times: [number, number][] = [
      [0, 0.4],
      [0.5, 0.9],
      [1.5, 1.9],
      [2, 2.4],
    ];
    expect(phrasesOf(times)).toEqual([0, 0, 1, 1]);
  });

  it('end after a long note', () => {
    const times: [number, number][] = [
      [0, 0.3],
      [0.3, 0.6],
      [0.6, 2],
      [2, 2.3],
      [2.3, 2.6],
      [2.6, 2.9],
    ];
    expect(phrasesOf(times)).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('go on while the notes are even, fast or slow', () => {
    for (const step of [0.15, 1.5]) {
      const times = Array.from({ length: 8 }, (_, i): [number, number] => [
        i * step,
        (i + 0.9) * step,
      ]);
      expect(new Set(phrasesOf(times)).size).toBe(1);
    }
  });
});

describe('corrections', () => {
  const analysis = createAnalysis(lineOf(60, 62, 64), {});

  it('split an event, which keeps its pitch', () => {
    const boundaries = splitAt(NO_CORRECTIONS, [0, 0.5, 1], 0.7)!;
    const events = getEvents(createTrack({ boundaries }), analysis)!;
    expect(events).toMatchObject([
      { start: 0 },
      { start: 0.5, end: 0.7, pitches: [62] },
      { start: 0.7, end: 0.95, pitches: [62] },
      { start: 1 },
    ]);
  });

  it('split a chord into two of the same', () => {
    const boundaries = splitAt(NO_CORRECTIONS, [0, 1], 0.5)!;
    const track = createTrack({ boundaries });
    const chords = createAnalysis(chordsAt(0, 1), {});
    expect(getEvents(track, chords)).toMatchObject([
      { start: 0, end: 0.5, pitches: CHORD },
      { start: 0.5, end: 0.9, pitches: CHORD },
      { start: 1, pitches: CHORD },
    ]);
  });

  it('join an event to the one before', () => {
    const boundaries = joinToPrevious(NO_CORRECTIONS, [0, 0.5, 1], 0.5)!;
    expect(starts(createTrack({ boundaries }), analysis)).toEqual([0, 1]);
  });

  it('still fit if a later version finds the note a little earlier', () => {
    const boundaries = { split: [], joined: [0.52] };
    expect(starts(createTrack({ boundaries }), analysis)).toEqual([0, 1]);
  });

  it('make one note sound as long as all that was joined', () => {
    const boundaries = { split: [], joined: [0.5] };
    const [first, last] = getEvents(createTrack({ boundaries }), analysis)!;
    expect(first.end).toBeCloseTo(0.95);
    // Not two phrases, with a pause where the second note was.
    expect(last.phrase).toBe(first.phrase);
  });

  it('take each other back', () => {
    const split = splitAt(NO_CORRECTIONS, [0, 0.5, 1], 0.7)!;
    expect(joinToPrevious(split, [0, 0.5, 0.7, 1], 0.7)).toEqual(
      NO_CORRECTIONS,
    );

    const joined = joinToPrevious(NO_CORRECTIONS, [0, 0.5, 1], 0.5)!;
    const boundaries = splitAt(joined, [0, 1], 0.5)!;
    expect(starts(createTrack({ boundaries }), analysis)).toEqual([0, 0.5, 1]);
    const again = joinToPrevious(boundaries, [0, 0.5, 1], 0.5)!;
    expect(again).toEqual(joined);
  });

  it('are refused where they make no sense', () => {
    // Before the first event, or almost where one begins
    expect(splitAt(NO_CORRECTIONS, [1, 2], 0.5)).toBeNull();
    expect(splitAt(NO_CORRECTIONS, [1, 2], 1.98)).toBeNull();
    expect(joinToPrevious(NO_CORRECTIONS, [1, 2], 1)).toBeNull();
    expect(joinToPrevious(NO_CORRECTIONS, [1, 2], 1.5)).toBeNull();
  });
});
