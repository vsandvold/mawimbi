// Four times as many clips and notes may take about four times as long, not
// sixteen times. Whoever compares each clip with each note does not notice it
// with the ten notes of another test, but on a song that was edited a lot, a
// slider then hangs (kb/decisions.md, 2026-12-30).
//
// A new function of this directory that takes clips or notes belongs in here.

import { expect, it } from 'vitest';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { type NoteEvent } from '../../notes/events';
import { getPhrases, getSections } from '../../selection/parts';
import { type Clip } from '../../tracks/clips';
import { getTiming, type Part, type Span } from '../arrangeParts';
import { arrangePercepts } from '../arrangePercepts';
import {
  changeSongEffect,
  changeSongGain,
  copyTime,
  getSongEffect,
  getSongGain,
  moveTime,
  pasteTime,
  removeTime,
  repeatTime,
} from '../arrangeSong';
import { mockTrack } from '../../../testUtils';
import { interleaveLyrics } from '../interleaveLyrics';
import { arrangeLyrics, arrangeNotes, arrangeTimes } from '../arrangeTimes';
import {
  joinAt,
  pasteSelection,
  placeSelection,
  repeatNotes,
  selectRange,
  trimEnd,
  trimStart,
} from '../arrangeTrack';
import {
  addFade,
  getFadeSeconds,
  getTrackFadeSpan,
  pasteTimeOfCurves,
  moveTimeOfCurves,
  removeTimeOfCurves,
  repeatTimeOfCurves,
} from '../curves';
import { getCurvePoints, type Ramp } from '../../tracks/curves';
import { getSpans } from '../noteSelection';
import {
  changeEffect,
  changeGain,
  changeLength,
  changePitch,
  limitMove,
  moveNotes,
  removeNotes,
  restoreNotes,
} from '../operations';
import { placeNotes } from '../placedNotes';
import { restoreInPlace } from '../restoreInPlace';
import { getSongBeats } from '../songBeats';

const SMALL = 250;
const GROWTH = 4;
/** Measured: 3 to 6 where it grows with the song, 13 to 16 with its square. */
const MAX_GROWTH = 8;
/** What takes less is not worth a comparison, and cannot be measured well. */
const NOTHING_MS = 0.5;
/** Another test can take the processor just then. */
const ATTEMPTS = 4;
const RUNS = 3;
const TIMEOUT_MS = 30_000;

const NOTE_S = 0.25;
const HOP_S = 0.025;
const TIMING = getTiming(2 * NOTE_S, true);

type Song = Part & {
  events: NoteEvent[];
  seconds: number;
  all: Span;
  middle: Span;
  beats: number[];
  ramps: Ramp[];
  features: PerceptualFeatures;
};

const OPERATIONS: Record<string, (song: Song) => unknown> = {
  placeNotes: ({ events, clips, seconds }) =>
    placeNotes(events, clips, seconds, 0),
  removeTime: (song) => removeTime([song], song.middle, TIMING),
  repeatTime: (song) => repeatTime([song], song.middle, 1, TIMING),
  copyTime: (song) => copyTime([song], song.middle, 0, TIMING),
  pasteTime: (song) =>
    pasteTime([song], [song], song.middle, { to: 0, isAfter: false }, TIMING),
  moveTime: (song) => moveTime([song], song.middle, 0, TIMING),
  changeSongGain: (song) => changeSongGain([song], song.all, -1, TIMING),
  'changeSongGain of everything': (song) =>
    changeSongGain([song], null, -1, TIMING),
  getSongGain: (song) => getSongGain([song], song.all, TIMING),
  changeSongEffect: (song) =>
    changeSongEffect([song], song.all, 'echo', 5, TIMING),
  getSongEffect: (song) => getSongEffect([song], song.all, 'echo', TIMING),
  getTrackFadeSpan: (song) => getTrackFadeSpan(song, song.all, TIMING),
  getCurvePoints: ({ ramps, seconds }) => getCurvePoints(ramps, seconds),
  addFade: ({ ramps, all }) => addFade({ volume: ramps }, 'volume', all, 'in'),
  getFadeSeconds: ({ ramps, all }) =>
    getFadeSeconds({ volume: ramps }, 'volume', all, 'in'),
  pasteTimeOfCurves: ({ ramps, middle }) =>
    pasteTimeOfCurves({ volume: ramps }, { volume: ramps }, middle, 0),
  removeTimeOfCurves: ({ ramps, middle }) =>
    removeTimeOfCurves({ volume: ramps }, middle),
  repeatTimeOfCurves: ({ ramps, middle }) =>
    repeatTimeOfCurves({ volume: ramps }, middle, 1),
  moveTimeOfCurves: ({ ramps, middle }) =>
    moveTimeOfCurves({ volume: ramps }, middle, 0),
  removeNotes: ({ clips, notes, recording }) =>
    removeNotes(clips, notes, recording),
  restoreNotes: ({ clips, notes, recording }) =>
    restoreNotes(clips, notes, recording),
  restoreInPlace: (song) =>
    restoreInPlace(song, { notes: song.notes, spans: song.notes }, false),
  changeGain: ({ clips, notes, recording }) =>
    changeGain(clips, notes, -1, recording),
  changePitch: ({ clips, notes, recording }) =>
    changePitch(clips, notes, 1, recording),
  changeEffect: ({ clips, notes, recording }) =>
    changeEffect(clips, notes, 'crush', 5, recording),
  changeLength: ({ clips, notes, recording }) =>
    changeLength(clips, notes, 1.1, recording),
  moveNotes: ({ clips, notes, recording }) =>
    moveNotes(clips, notes, 1, recording),
  limitMove: ({ clips, notes }) => limitMove(clips, notes, -1),
  getSpans: ({ clips, notes, recording }) =>
    getSpans(notes, 'all', clips, recording),
  selectRange: (song) => selectRange(song, song.all, TIMING),
  'selectRange without notes': (song) =>
    selectRange({ ...song, notes: [] }, song.all, TIMING),
  repeatNotes: (song) => {
    const { start, end } = song.middle;
    const selection = selectRange(song, song.middle, TIMING);
    const period = { start, length: end - start };
    return repeatNotes(song, selection, period, 1, TIMING);
  },
  placeSelection: (song) =>
    placeSelection(
      song,
      selectRange(song, song.middle, TIMING),
      { shift: 1, isCopy: false, isAdded: false },
      TIMING,
    ),
  pasteSelection: (song) =>
    pasteSelection(
      song,
      { part: song, selection: selectRange(song, song.middle, TIMING) },
      { shift: 1, isAdded: false },
      TIMING,
    ),
  joinAt: (song) => joinAt(song, song, song.middle.start, TIMING),
  trimStart: (song) => trimStart(song, song.middle.start, TIMING),
  trimEnd: (song) => trimEnd(song, song.middle.start, TIMING),
  arrangeTimes: ({ beats, clips }) => arrangeTimes(beats, clips),
  arrangeNotes: ({ events, clips }) =>
    arrangeNotes(events.map(toMelodyNote), clips),
  arrangeLyrics: ({ events, clips }) => arrangeLyrics(toLyrics(events), clips),
  interleaveLyrics: ({ events, clips }) => {
    const track = mockTrack({ clips: [...clips] });
    const segments = toLyrics(events);
    return interleaveLyrics([
      { track, segments },
      { track, segments },
    ]);
  },
  getSongBeats: ({ beats, clips, seconds }) =>
    getSongBeats(beats, clips, 0, seconds),
  arrangePercepts: ({ features, clips }) => arrangePercepts(features, clips),
  getSections: ({ notes, beats }) => {
    const grid = { beats, shift: 0 };
    return getSections(getPhrases(notes, 'hit', grid), grid, 16);
  },
};

const songs = [
  // Each clip has a volume of its own, or they would be joined.
  ['cut everywhere', SMALL, () => 0],
  // As after moving every note by hand.
  ['all moved', SMALL, (i: number) => 0.01 * (i % 7) + 0.002 * i],
] as const;

for (const [name, count, getMove] of songs) {
  it.each(Object.entries(OPERATIONS))(
    `%s grows with the song, not with its square (${name})`,
    (_, operate) => {
      const small = makeSong(count, getMove);
      const large = makeSong(GROWTH * count, getMove);
      let growth = Infinity;
      for (let i = 0; i < ATTEMPTS && growth > MAX_GROWTH; i++) {
        const before = Math.max(
          NOTHING_MS,
          measure(() => operate(small)),
        );
        growth = Math.min(growth, measure(() => operate(large)) / before);
      }
      expect(growth).toBeLessThanOrEqual(MAX_GROWTH);
    },
    TIMEOUT_MS,
  );
}

function measure(run: () => unknown): number {
  const times = Array.from({ length: RUNS }, () => {
    const startedAt = performance.now();
    run();
    return performance.now() - startedAt;
  });
  return Math.min(...times);
}

/** As many clips as notes. */
function makeSong(count: number, getMove: (i: number) => number): Song {
  const seconds = count * NOTE_S;
  const events: NoteEvent[] = Array.from({ length: count }, (_, i) => ({
    start: i * NOTE_S,
    end: (i + 1) * NOTE_S,
    pitches: [60],
    phrase: Math.floor(i / 8),
  }));
  const clips: Clip[] = events.map(({ start }, i) => ({
    id: `${i}`,
    start: start + getMove(i),
    offset: start,
    length: NOTE_S,
    gainDb: -1 - (i % 9),
    echo: 1 + (i % 9),
  }));
  clips.sort((a, b) => a.start - b.start);
  return {
    clips,
    notes: placeNotes(events, clips, seconds, 0),
    recording: { duration: seconds, homeShift: 0 },
    events,
    seconds,
    all: { start: 0, end: seconds },
    middle: { start: seconds / 4, end: seconds / 2 },
    beats: Array.from({ length: count / 2 }, (_, i) => 2 * i * NOTE_S),
    // No more than there may be.
    ramps: Array.from({ length: count / 8 }, (_, i) => ({
      id: `${i}`,
      start: i * 8 * NOTE_S,
      end: (i * 8 + 5) * NOTE_S,
      from: 0,
      to: 1,
    })),
    features: makeFeatures(Math.round(seconds / HOP_S)),
  };
}

function makeFeatures(count: number): PerceptualFeatures {
  const series = () => new Float32Array(count).fill(0.5);
  return {
    hop: HOP_S,
    count,
    loudness: series(),
    pitch: series(),
    tonalness: series(),
    noisiness: series(),
    tristimulus: new Float32Array(3 * count),
    sharpness: series(),
    regionMidi: series(),
    regionSpread: series(),
    attack: series(),
  };
}

const toMelodyNote = ({ start, end }: NoteEvent) => ({
  startTime: start,
  endTime: end,
  midiNote: 60,
});

/** A line of eight words after the other. */
function toLyrics(events: readonly NoteEvent[]) {
  const words = events.map(({ start, end }) => ({ text: 'la', start, end }));
  return Array.from({ length: Math.ceil(words.length / 8) }, (_, i) => {
    const line = words.slice(8 * i, 8 * i + 8);
    const text = line.map((word) => word.text).join(' ');
    return { text, start: line[0].start, end: line.at(-1)!.end, words: line };
  });
}
