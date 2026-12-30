import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TrackAnalysisCache from '../../analysis/TrackAnalysisCache';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import * as events from '../../notes/events';
import { type Track } from '../../tracks/types';
import { getPart } from '../getPart';
import { usePreparedParts } from '../usePreparedParts';

const trackAnalysis = new TrackAnalysisCache();
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => ({ trackAnalysis }),
}));

const tracks = ['a', 'b'].map((trackId, index): Track => ({
  trackId,
  index,
  color: { r: 0, g: 0, b: 0 },
  fileName: `${trackId}.wav`,
  duration: 2,
  startTime: 0,
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(events, 'findEvents');
  trackAnalysis.invalidateAll();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('finds the notes of each track once they can be known, and only once', () => {
  renderHook(() => usePreparedParts(tracks));
  analyse('a');
  analyse('b');
  expect(events.findEvents).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(events.findEvents).toHaveBeenCalledTimes(2);

  // What a panel asks for when it opens.
  const parts = tracks.map((track) =>
    getPart(track, trackAnalysis.get(track.trackId)),
  );
  expect(parts.map(({ notes }) => notes.length)).toEqual([2, 2]);
  expect(events.findEvents).toHaveBeenCalledTimes(2);
});

it('takes a break after each track', () => {
  renderHook(() => usePreparedParts(tracks));
  analyse('a');
  analyse('b');
  vi.advanceTimersToNextTimer();
  expect(events.findEvents).toHaveBeenCalledOnce();
});

it('stops with the project', () => {
  const { unmount } = renderHook(() => usePreparedParts(tracks));
  analyse('a');
  unmount();
  analyse('b');
  vi.runAllTimers();
  expect(events.findEvents).not.toHaveBeenCalled();
});

function analyse(trackId: string): void {
  const notes = [0, 1].map((startTime) => ({
    startTime,
    endTime: startTime + 0.9,
    midiNote: 60,
    confidence: 1,
  }));
  trackAnalysis.setPercepts(trackId, {} as PerceptualFeatures, '');
  trackAnalysis.setMelody(trackId, { timeResolution: 0.01, notes });
  trackAnalysis.setRhythm(trackId, {
    bpm: 60,
    confidence: 4,
    ticks: [0, 1],
    onsets: [0, 1],
  });
}
