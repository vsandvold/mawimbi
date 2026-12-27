// Turns the clips of a track into what is played: whole samples, joined where
// the recording simply runs on, and with a short fade at every other edge.

import * as Tone from 'tone';
import { getClipEnd, joinClips, type Clip } from './clips';

/** Short enough not to be heard as a fade, long enough not to click. */
export const EDGE_FADE_SECONDS = 0.01;
/** Rounding, here or in a decoder, can move the end of a recording by one. */
const END_TOLERANCE_SAMPLES = 1;

/** All in samples, but for `gain`, which is a factor. */
export type Segment = {
  /** In the song. */
  start: number;
  /** In the recording. */
  offset: number;
  length: number;
  fadeIn: number;
  fadeOut: number;
  gain: number;
};

/**
 * What to play of a recording of `recordingLength` samples, in the order of
 * its beginning. `clips` have to be in that order as well.
 */
export function toSegments(
  clips: Clip[],
  recordingLength: number,
  sampleRate: number,
): Segment[] {
  // Played as one, a cut that nothing was done about is not heard, whatever
  // the browser does.
  return joinClips(clips, 0.5 / sampleRate)
    .map((clip) => toSegment(clip, recordingLength, sampleRate))
    .filter(({ length }) => length > 0);
}

export function getSegmentEnd({ start, length }: Segment): number {
  return start + length;
}

function toSegment(
  clip: Clip,
  recordingLength: number,
  sampleRate: number,
): Segment {
  const toSamples = (seconds: number) => Math.round(seconds * sampleRate);
  const edgeFade = toSamples(EDGE_FADE_SECONDS);
  const start = toSamples(clip.start);
  const offset = toSamples(clip.offset);
  const available = recordingLength - offset;
  // From the rounded end, so that it is where the next clip begins.
  const wanted = toSamples(getClipEnd(clip)) - start;
  const isAtEnd = wanted >= available - END_TOLERANCE_SAMPLES;
  const length = isAtEnd ? available : wanted;
  const segment = {
    start,
    offset,
    length,
    fadeIn: Math.min(toSamples(clip.fadeIn ?? 0), length),
    fadeOut: Math.min(toSamples(clip.fadeOut ?? 0), length),
    gain: Tone.dbToGain(clip.gainDb ?? 0),
  };

  // Where the recording itself begins or ends, it sounds as it was recorded.
  if (!clip.fadeIn && offset > 0) {
    segment.fadeIn = Math.min(edgeFade, length);
  }
  if (!clip.fadeOut && !isAtEnd) {
    // Plays on under the beginning of the next one.
    segment.length = Math.min(length + edgeFade, available);
    segment.fadeOut = Math.min(edgeFade, segment.length);
  }
  return segment;
}
