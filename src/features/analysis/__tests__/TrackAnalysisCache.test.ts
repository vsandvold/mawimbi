import { expect, it, vi } from 'vitest';
import TrackAnalysisCache from '../TrackAnalysisCache';

const percepts = { count: 1 } as never;
const melody = { notes: [] } as never;
const rhythm = { bpm: 120 } as never;

it('keeps melody and rhythm when an effect changes the percepts', () => {
  const cache = new TrackAnalysisCache();
  cache.setPercepts('a', percepts, 'dry');
  cache.setMelody('a', melody);
  cache.setRhythm('a', rhythm);
  const wet = { count: 2 } as never;
  cache.setPercepts('a', wet, 'wet', 3);
  expect(cache.get('a')).toEqual({
    percepts: wet,
    effectsParamsHash: 'wet',
    pitchSemitones: 3,
    melody,
    rhythm,
  });
  expect(cache.getPercepts('a')).toBe(wet);
  expect(cache.getMelody('a')).toBe(melody);
  expect(cache.getRhythm('a')).toBe(rhythm);
});

it('drops what arrives for a track that is gone', () => {
  const cache = new TrackAnalysisCache();
  cache.setPercepts('a', percepts, 'dry');
  cache.invalidate('a');
  cache.setMelody('a', melody);
  cache.setRhythm('a', rhythm);
  expect(cache.get('a')).toBeUndefined();
});

it('tells the listeners of a track, with a new object every time', () => {
  const cache = new TrackAnalysisCache();
  const listener = vi.fn();
  const unsubscribe = cache.subscribe('a', listener);
  cache.setPercepts('b', percepts, 'dry');
  expect(listener).not.toHaveBeenCalled();

  cache.setPercepts('a', percepts, 'dry');
  cache.setMelody('a', melody);
  const [[first], [second]] = listener.mock.calls;
  expect(second).toBe(cache.get('a'));
  expect(second).not.toBe(first);

  unsubscribe();
  cache.setRhythm('a', rhythm);
  expect(listener).toHaveBeenCalledTimes(2);
});

it('forgets every track at once', () => {
  const cache = new TrackAnalysisCache();
  cache.setPercepts('a', percepts, 'dry');
  cache.setPercepts('b', percepts, 'dry');
  cache.invalidateAll();
  expect(cache.get('a') ?? cache.get('b')).toBeUndefined();
});
