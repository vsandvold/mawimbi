import { describe, expect, it } from 'vitest';
import { type Track } from '../../tracks/types';
import { selectBeatTrack } from '../selectBeatTrack';

const track = (
  trackId: string,
  confidence: number,
  change: Partial<Track> = {},
): Track => ({
  trackId,
  index: 0,
  startTime: 0,
  color: { r: 0, g: 0, b: 0 },
  fileName: trackId,
  tempo: { bpm: 120, confidence },
  ...change,
});
const selected = (...tracks: Track[]) => selectBeatTrack(tracks)?.trackId;

describe('selectBeatTrack', () => {
  it('trusts the most confident track', () => {
    expect(selected(track('a', 2), track('b', 3))).toBe('b');
  });

  it('prefers drums, even if a bass is more confident', () => {
    const bass = track('bass', 3, { instrument: 'bass' });
    const drums = track('drums', 1.9, { instrument: 'drums' });
    expect(selected(bass, drums)).toBe('drums');
  });

  it('does not follow drums that have no beat', () => {
    const shaker = track('shaker', 0.5, { instrument: 'percussion' });
    expect(selected(track('a', 2), shaker)).toBe('a');
  });

  it('follows only what is audible', () => {
    const muted = track('muted', 4, { mute: true });
    expect(selected(muted, track('a', 2))).toBe('a');
    expect(selected(track('a', 4), track('b', 2, { solo: true }))).toBe('b');
  });

  it('is null without a tempo to trust', () => {
    expect(selectBeatTrack([])).toBeNull();
    expect(selectBeatTrack([track('a', 1)])).toBeNull();
    expect(selectBeatTrack([track('a', 2, { tempo: undefined })])).toBeNull();
  });
});
