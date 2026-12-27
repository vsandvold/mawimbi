import { describe, expect, it } from 'vitest';
import { type Clip } from '../../tracks/clips';
import { type TranscriptionWord } from '../../transcription/types';
import {
  arrangeLyrics,
  arrangeNotes,
  arrangeTimes,
  findMostHeard,
} from '../arrangeTimes';

const clip = (
  start: number,
  offset: number,
  length: number,
  rest: Partial<Clip> = {},
): Clip => ({ id: `${start}-${offset}`, start, offset, length, ...rest });

/** Played later, then its beginning once more, and 4 to 6 not at all. */
const CLIPS = [clip(10, 6, 2), clip(13, 0, 4)];

describe('arrangeTimes', () => {
  it('puts every time where its piece is, in the order of the song', () => {
    expect(arrangeTimes([1, 3, 5, 7], CLIPS)).toEqual([11, 14, 16]);
  });

  it('counts a time on a cut once', () => {
    expect(arrangeTimes([2], [clip(0, 0, 2), clip(2, 2, 2)])).toEqual([2]);
  });

  it('counts twice what is played twice, but not at the same moment', () => {
    expect(arrangeTimes([1], [clip(0, 0, 2), clip(4, 0, 2)])).toEqual([1, 5]);
    expect(arrangeTimes([1], [clip(0, 0, 2), clip(0, 0, 2)])).toEqual([1]);
  });

  it('knows no end of a recording whose length is not known yet', () => {
    expect(arrangeTimes([0, 100], [clip(8, 0, Infinity)])).toEqual([8, 108]);
  });

  it('has nothing for a track without clips', () => {
    expect(arrangeTimes([1], [])).toEqual([]);
  });
});

describe('arrangeNotes', () => {
  const note = (startTime: number, endTime: number, midiNote = 60) => ({
    startTime,
    endTime,
    midiNote,
  });

  it('moves notes, and cuts off what is not played of them', () => {
    expect(arrangeNotes([note(1, 2), note(3, 5), note(7, 9)], CLIPS)).toEqual([
      note(11, 12),
      note(14, 15),
      note(16, 17),
    ]);
  });

  it('keeps a note whole across a cut that only changes the volume', () => {
    const clips = [clip(0, 0, 2), clip(2, 2, 2, { gainDb: -6 })];
    expect(arrangeNotes([note(1, 3)], clips)).toEqual([note(1, 3)]);
  });

  it('changes the pitch and the length of the notes with their clip', () => {
    const clips = [clip(0, 0, 2), clip(2, 2, 2, { semitones: 3, stretch: 2 })];
    expect(arrangeNotes([note(0, 1), note(2, 3)], clips)).toEqual([
      note(0, 1),
      note(2, 4, 63),
    ]);
    expect(arrangeTimes([1, 3], clips)).toEqual([1, 4]);
  });

  it('keeps the bends with the part that they belong to', () => {
    const bent = { ...note(0, 4), pitchBends: [0, 1, 2, 3] };
    const [half] = arrangeNotes([bent], [clip(5, 2, 2)]);
    expect(half).toEqual({ ...note(5, 7), pitchBends: [2, 3] });
  });
});

describe('arrangeLyrics', () => {
  const word = (text: string, start: number, end: number) => ({
    text,
    start,
    end,
  });
  const segment = (...words: TranscriptionWord[]) => ({
    text: words.map(({ text }) => text).join(' '),
    start: words[0].start,
    end: words[words.length - 1].end,
    words,
  });
  const FIRST = segment(word('one', 0, 1), word('two', 1, 2));
  const SECOND = segment(word('three', 4, 5), word('four', 6, 7));

  it('leaves the lyrics of an uncut track as they are, but later', () => {
    expect(arrangeLyrics([FIRST, SECOND], [clip(3, 0, 8)])).toEqual([
      segment(word('one', 3, 4), word('two', 4, 5)),
      segment(word('three', 7, 8), word('four', 9, 10)),
    ]);
  });

  it('follows the order of the song, and leaves out what is cut', () => {
    expect(arrangeLyrics([FIRST, SECOND], CLIPS)).toEqual([
      segment(word('four', 10, 11)),
      segment(word('one', 13, 14), word('two', 14, 15)),
    ]);
  });

  it('keeps a line together when one of its words is moved a little', () => {
    const clips = [clip(0, 0, 1), clip(1.2, 1, 1), clip(4, 4, 4)];
    expect(arrangeLyrics([FIRST], clips)).toEqual([
      segment(word('one', 0, 1), word('two', 1.2, 2.2)),
    ]);
  });

  it('starts a line anew when it is repeated', () => {
    const clips = [clip(0, 0, 2), clip(2, 0, 2)];
    expect(arrangeLyrics([FIRST], clips)).toHaveLength(2);
  });

  it('shows a word where the most of it is heard, never in two halves', () => {
    const clips = [clip(0, 0, 1.4), clip(5, 1.4, 1)];
    expect(arrangeLyrics([FIRST], clips)).toEqual([
      segment(word('one', 0, 1), word('two', 5, 5.6)),
    ]);
  });

  it('keeps a last word that is said to end after the recording', () => {
    const late = segment(word('one', 0, 1), word('two', 1.9, 2.4));
    const clips = [clip(5, 0, 2)];
    expect(arrangeLyrics([late], clips, 2)).toEqual([
      segment(word('one', 5, 6), word('two', 6.9, 7)),
    ]);
  });

  it('breaks a line where another one is put into it', () => {
    const clips = [clip(0, 0, 1), clip(1, 4, 1), clip(2, 1, 1)];
    const lines = arrangeLyrics([FIRST, SECOND], clips);
    expect(lines.map(({ text }) => text)).toEqual(['one', 'three', 'two']);
  });

  it('places a line without word times as a whole', () => {
    const line = { text: 'la la', start: 1, end: 3, words: [] };
    expect(arrangeLyrics([line], CLIPS)).toEqual([
      { ...line, start: 14, end: 16 },
    ]);
    expect(arrangeLyrics([line], [clip(0, 4, 2)])).toEqual([]);
  });
});

describe('findMostHeard', () => {
  it('is the clip that fills most of a stretch of the song', () => {
    expect(findMostHeard(CLIPS, 11.5, 13.2)).toBe(CLIPS[0]);
    expect(findMostHeard(CLIPS, 11.8, 14)).toBe(CLIPS[1]);
    expect(findMostHeard(CLIPS, 12.2, 12.8)).toBeNull();
  });
});
