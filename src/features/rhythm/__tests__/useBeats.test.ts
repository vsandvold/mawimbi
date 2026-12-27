import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import TrackAnalysisCache from '../../analysis/TrackAnalysisCache';
import { type PerceptualFeatures } from '../../stringmode/perceptualFeatures';
import { type Track } from '../../tracks/types';
import { useBeats } from '../useBeats';

const service = { trackAnalysis: new TrackAnalysisCache() };
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => service,
}));

const ticks = Array.from({ length: 16 }, (_, i) => 1 + i * 0.5);
const rhythm = {
  bpm: 120,
  confidence: 3,
  ticks,
  onsets: ticks.map((tick) => tick - 0.013),
};
const track: Track = {
  trackId: 'drums',
  index: 0,
  startTime: 8,
  color: { r: 0, g: 0, b: 0 },
  fileName: 'drums',
  tempo: { bpm: 120, confidence: 3 },
};

beforeEach(() => {
  service.trackAnalysis = new TrackAnalysisCache();
  service.trackAnalysis.setPercepts('drums', {} as PerceptualFeatures, '');
});

it('has no beats until the analysis arrives, then has them in project time', () => {
  const { result } = renderHook(() => useBeats([track]));
  expect(result.current).toEqual([]);
  act(() => service.trackAnalysis.setRhythm('drums', rhythm));
  const misses = result.current.map((beat) => Math.abs(beat - 9));
  expect(Math.min(...misses)).toBeLessThan(0.001);
});

it('keeps its array until the beats change', () => {
  service.trackAnalysis.setRhythm('drums', rhythm);
  const { result, rerender } = renderHook(({ tracks }) => useBeats(tracks), {
    initialProps: { tracks: [track] },
  });
  const before = result.current;
  expect(before.length).toBeGreaterThan(0);
  rerender({ tracks: [{ ...track, volume: 50 }] });
  expect(result.current).toBe(before);
  rerender({ tracks: [{ ...track, mute: true }] });
  expect(result.current).toEqual([]);
});

it('follows the clips of its track', () => {
  service.trackAnalysis.setRhythm('drums', rhythm);
  const clips = [{ id: 'a', start: 2, offset: 4.9, length: 1 }];
  const { result } = renderHook(() => useBeats([{ ...track, clips }]));
  expect(result.current).toHaveLength(2);
  expect(result.current[0]).toBeCloseTo(2.1, 2);
  expect(result.current[1]).toBeCloseTo(2.6, 2);
});
