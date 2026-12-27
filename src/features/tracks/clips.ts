// What a track plays of its recording, and when (spec 013, decision 1). The
// recording itself never changes, so whatever is cut can be brought back.

import { type Track } from './types';

/** All times are in seconds. */
export type Clip = {
  id: string;
  /** Where it begins in the song. */
  start: number;
  /** Where it begins in the recording. */
  offset: number;
  length: number;
  /** From silence, at most as long as the clip. */
  fadeIn?: number;
  /** To silence, at most as long as the clip. */
  fadeOut?: number;
  gainDb?: number;
};

export const MIN_CLIP_SECONDS = 0.05;
export const MAX_CLIPS = 2000;
export const MIN_CLIP_GAIN_DB = -24;
export const MAX_CLIP_GAIN_DB = 9;

const WHOLE_RECORDING_ID = 'recording';

export function getClipEnd({ start, length }: Clip): number {
  return start + length;
}

/**
 * The clips of a track. One that was never cut has a single one, its whole
 * recording. Nothing but this should read `startTime` to place sound. Until
 * the sound of a track from an older project is loaded, its length is not
 * known, and that clip is endless.
 */
export function getClips({
  startTime,
  duration = Infinity,
  clips,
}: Pick<Track, 'startTime' | 'duration' | 'clips'>): Clip[] {
  return (
    clips ?? [
      {
        id: WHOLE_RECORDING_ID,
        start: startTime,
        offset: 0,
        length: duration,
      },
    ]
  );
}
