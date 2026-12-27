import { describe, expect, it } from 'vitest';
import { type NoteEvent } from '../../notes/events';
import { type Clip } from '../../tracks/clips';
import { getTiming, type Part } from '../arrangeParts';
import { copyTime, removeTime, repeatTime } from '../arrangeSong';
import { repeatNotes } from '../arrangeTrack';
import { countPhrases, selectAround } from '../noteSelection';
import { moveNotes, removeNotes, restoreNotes } from '../operations';
import { getNoteStart, placeNotes } from '../placedNotes';

const DURATION = 12;
const RECORDING = { duration: DURATION, homeShift: 0 };
const WHOLE: Clip = { id: 'all', start: 0, offset: 0, length: DURATION };
const TIMING = getTiming(0.5, true);
/** Three phrases of four beats, in which all notes touch. */
const EVENTS: NoteEvent[] = Array.from({ length: 12 }, (_, i) => ({
  start: 0.5 + i,
  end: 1.5 + i,
  pitches: [60],
  phrase: Math.floor(i / 4),
}));

describe('phrases of the song', () => {
  it('are those that are heard, one after the other', () => {
    const clips = repeatTime([part()], { start: 0.5, end: 4.5 }, 1, TIMING)[0]!;
    const notes = place(clips);
    expect(countPhrases(notes)).toBe(4);
    const second = selectAround(notes, notes[5], {
      width: 'phrase',
      phrases: 1,
    });
    expect(second.map(getNoteStart).map(round)).toEqual([4.5, 5.5, 6.5, 7.5]);
    expect(second.map(({ index }) => index)).toEqual([0, 1, 2, 3]);
  });

  it('are apart when something comes between their notes', () => {
    const span = { start: 8.5, end: 12.5 };
    const clips = copyTime([part()], span, 2.5, TIMING)[0]!;
    const phrases = place(clips).map(({ phrase }) => phrase);
    expect(phrases.slice(0, 8)).toEqual([0, 0, 1, 1, 1, 1, 2, 2]);
  });

  it('do not change when a note is moved past another', () => {
    const clips = moveNotes([WHOLE], [place([WHOLE])[4]], -1.2, RECORDING)!;
    const notes = place(clips);
    expect(countPhrases(notes)).toBe(3);
    expect(notes[3]).toMatchObject({ index: 4, phrase: 1 });
  });
});

describe('what was taken out', () => {
  it('can be stepped to, and put back', () => {
    const clips = removeNotes([WHOLE], place([WHOLE]).slice(4, 6), RECORDING)!;
    const removed = place(clips).filter((note) => note.isRemoved);
    expect(removed.map(getNoteStart)).toEqual([4.5, 5.5]);
    expect(restoreNotes(clips, removed, RECORDING)).toBeNull();
  });

  it('is not there where time was taken out with it', () => {
    for (const start of [0, 4.5, 8.5]) {
      const span = { start, end: start + 4 };
      const clips = removeTime([part()], span, TIMING)[0]!;
      const removed = place(clips).filter((note) => note.isRemoved);
      // At the end, nothing has closed up over it.
      expect(removed).toHaveLength(start === 8.5 ? 4 : 0);
    }
  });

  it('is put back into the copy that it was taken from', () => {
    const [clips] = repeatTime([part()], { start: 0.5, end: 4.5 }, 1, TIMING);
    const copy = place(clips!).filter(({ index }) => index === 1)[1];
    const without = removeNotes(clips!, [copy], RECORDING)!;
    const removed = place(without).filter((note) => note.isRemoved);
    expect(removed.map(getNoteStart).map(round)).toEqual([5.5]);
    const back = place(restoreNotes(without, removed, RECORDING)!);
    expect(back.map(({ index }) => index)).toEqual(
      place(clips!).map(({ index }) => index),
    );
  });

  it('is not between the notes that took its place', () => {
    const notes = place([WHOLE]).slice(0, 4);
    const selection = { notes, spans: notes };
    const period = { start: 0.5, length: 4 };
    const clips = repeatNotes(part(), selection, period, 1, TIMING)!;
    expect(place(clips).map(({ index }) => index)).toEqual([
      0, 1, 2, 3, 0, 1, 2, 3, 8, 9, 10, 11,
    ]);
  });

  it('is not under the copy of a single note', () => {
    const notes = place([WHOLE]).slice(4, 5);
    const period = { start: 4.5, length: 1 };
    const clips = repeatNotes(
      part(),
      { notes, spans: notes },
      period,
      1,
      TIMING,
    )!;
    expect(place(clips).map(({ index }) => index)).toEqual([
      0, 1, 2, 3, 4, 4, 6, 7, 8, 9, 10, 11,
    ]);
  });
});

function part(): Part {
  return { clips: [WHOLE], notes: place([WHOLE]), recording: RECORDING };
}

function place(clips: readonly Clip[]) {
  return placeNotes(EVENTS, clips, DURATION, 0);
}

function round(time: number): number {
  return Number(time.toFixed(4));
}
