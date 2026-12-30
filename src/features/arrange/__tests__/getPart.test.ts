import { expect, it } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { type FoundInSound } from '../../notes/getEvents';
import { getPart } from '../getPart';

const note = (startTime: number) => ({
  startTime,
  endTime: startTime + 0.4,
  midiNote: 60,
  confidence: 1,
});

it('looks for the notes again only if something about them has changed', () => {
  const analysis = {
    melody: { notes: [note(1), note(2)], timeResolution: 0.01 },
    rhythm: { onsets: [1, 2], ticks: [], bpm: 120, confidence: 4 },
  } as unknown as FoundInSound;
  const track = mockTrack({ duration: 4 });
  const part = getPart(track, analysis);
  expect(part.notes).toHaveLength(2);
  expect(getPart({ ...track, volume: 3 }, analysis)).toBe(part);

  const clips = [{ id: 'a', start: 5, offset: 0, length: 4 }];
  const moved = getPart({ ...track, clips }, analysis);
  expect(moved.notes.map(({ shift }) => shift)).toEqual([5, 5]);
  const boundaries = { split: [], joined: [part.notes[1].event.start] };
  expect(getPart({ ...track, boundaries }, analysis).notes).toHaveLength(1);
  const silent = {
    melody: { ...analysis.melody!, notes: [] },
    rhythm: { ...analysis.rhythm!, onsets: [] },
  };
  expect(getPart(track, silent).notes).toHaveLength(0);
});
