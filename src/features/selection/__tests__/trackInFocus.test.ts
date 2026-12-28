import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockTrack } from '../../../testUtils';
import {
  getNeighbourStop,
  getStopInFocus,
  getTrackInFocus,
  setTrackInFocus,
  isMixInFocus,
  stepFocus,
  WHOLE_MIX,
} from '../trackInFocus';
import { useKeepTrackInFocus } from '../useTrackInFocus';

const TRACK_IDS = ['old', 'middle', 'new'];

afterEach(() => setTrackInFocus(null));

describe('stepping', () => {
  it.each([
    ['old', 'next', 'middle'],
    ['new', 'previous', 'middle'],
    ['new', 'next', 'new'],
    ['old', 'previous', 'old'],
    ['gone', 'next', 'gone'],
  ] as const)('from %s to the %s is %s', (from, step, to) => {
    setTrackInFocus(from);
    stepFocus(TRACK_IDS, step);
    expect(getTrackInFocus()).toBe(to);
  });

  it('knows that nothing comes after the ends', () => {
    setTrackInFocus('new');
    expect(getNeighbourStop(TRACK_IDS, 'next')).toBeNull();
    expect(getNeighbourStop(TRACK_IDS, 'previous')).toBe('middle');
  });
});

describe('the whole mix', () => {
  const STOPS = [WHOLE_MIX, ...TRACK_IDS] as const;

  it('is below the oldest track, which stays the one in focus', () => {
    setTrackInFocus('old');
    stepFocus(STOPS, 'previous');
    expect(getStopInFocus(STOPS)).toBe(WHOLE_MIX);
    expect(getTrackInFocus()).toBe('old');
    expect(getNeighbourStop(STOPS, 'previous')).toBeNull();
    stepFocus(STOPS, 'next');
    expect(isMixInFocus()).toBe(false);
    expect(getTrackInFocus()).toBe('old');
  });

  it('is passed over where it is no stop', () => {
    setTrackInFocus('old');
    stepFocus(STOPS, 'previous');
    expect(getStopInFocus(TRACK_IDS)).toBe('old');
    stepFocus(TRACK_IDS, 'next');
    expect(getStopInFocus(STOPS)).toBe('middle');
  });

  it('is left for a track that is added', () => {
    setTrackInFocus('old');
    stepFocus(STOPS, 'previous');
    setTrackInFocus('newest');
    expect(isMixInFocus()).toBe(false);
  });
});

describe('the track in focus', () => {
  const render = (...trackIds: string[]) => {
    const toTracks = (ids: string[]) =>
      ids.map((trackId) => mockTrack({ trackId }));
    const { rerender, unmount } = renderHook(
      ({ tracks }) => useKeepTrackInFocus(tracks),
      { initialProps: { tracks: toTracks(trackIds) } },
    );
    return {
      setTracks: (...ids: string[]) => rerender({ tracks: toTracks(ids) }),
      unmount,
    };
  };

  it('is the newest when the project opens', () => {
    render(...TRACK_IDS);
    expect(getTrackInFocus()).toBe('new');
  });

  it('stays when others change, and goes to one that is added', () => {
    const { setTracks } = render(...TRACK_IDS);
    setTrackInFocus('old');
    setTracks('middle', 'new', 'old');
    expect(getTrackInFocus()).toBe('old');
    setTracks(...TRACK_IDS, 'newest');
    expect(getTrackInFocus()).toBe('newest');
  });

  it('is another one when it is gone', () => {
    const { setTracks, unmount } = render(...TRACK_IDS);
    setTracks('old', 'middle');
    expect(getTrackInFocus()).toBe('middle');
    setTracks();
    expect(getTrackInFocus()).toBeNull();
    setTracks('old');
    unmount();
    expect(getTrackInFocus()).toBeNull();
  });

  it('is not taken away by an undo of the newest', () => {
    const { setTracks } = render(...TRACK_IDS);
    setTrackInFocus('old');
    setTracks('old', 'middle');
    expect(getTrackInFocus()).toBe('old');
  });
});
