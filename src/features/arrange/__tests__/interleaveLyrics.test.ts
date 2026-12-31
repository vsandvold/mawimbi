import { mockTrack } from '../../../testUtils';
import { type TranscriptionSegment } from '../../transcription/types';
import { interleaveLyrics } from '../interleaveLyrics';

const line = (text: string, start: number): TranscriptionSegment => ({
  text,
  start,
  end: start + 1,
  words: [{ text, start, end: start + 1 }],
});
const lead = mockTrack({ trackId: 'lead', duration: 20 });
const choir = mockTrack({ trackId: 'choir', duration: 20 });

const read = (voices: Parameters<typeof interleaveLyrics>[0]) =>
  interleaveLyrics(voices).map(
    ({ track, text, start }) => `${track.trackId} ${text} ${start}`,
  );

it('takes turns, line for line', () => {
  const voices = [
    { track: lead, segments: [line('one', 1), line('three', 5)] },
    { track: choir, segments: [line('two', 3), line('both', 5)] },
  ];
  expect(read(voices)).toEqual([
    'lead one 1',
    'choir two 3',
    'lead three 5',
    'choir both 5',
  ]);
});

it('goes by the song, not by the recordings', () => {
  const late = { ...lead, startTime: 10 };
  const repeated = {
    ...choir,
    clips: [
      { id: 'a', start: 0, offset: 2, length: 3 },
      { id: 'b', start: 15, offset: 2, length: 3 },
    ],
  };
  const voices = [
    { track: late, segments: [line('one', 1)] },
    { track: repeated, segments: [line('two', 3), line('cut', 8)] },
  ];
  expect(read(voices)).toEqual(['choir two 1', 'lead one 11', 'choir two 16']);
});
