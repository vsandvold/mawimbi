import { type Track } from './features/tracks/types';

export function mockTrack(trackProps: Partial<Track> = {}): Track {
  return {
    color: {
      r: 255,
      g: 255,
      b: 255,
    },
    fileName: 'test.wav',
    trackId: 'track-0',
    index: 0,
    startTime: 0,
    ...trackProps,
  };
}
