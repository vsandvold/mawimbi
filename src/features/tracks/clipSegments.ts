// Turns the clips of a track into what is played: whole samples, joined where
// the recording simply runs on, and with a short fade at every other edge.

import * as Tone from 'tone';
import { type Clip } from './clips';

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
  return joinClips(clips, sampleRate)
    .map((clip) => toSegment(clip, recordingLength, sampleRate))
    .filter(({ length }) => length > 0);
}

export function getSegmentEnd({ start, length }: Segment): number {
  return start + length;
}

/**
 * A cut that nothing was done about must not be heard. Played as one, that
 * is true whatever the browser does.
 */
function joinClips(clips: Clip[], sampleRate: number): Clip[] {
  const tolerance = 0.5 / sampleRate;
  const joined: Clip[] = [];
  // Clips may overlap, so the one that is continued need not be the last.
  let open: Clip[] = [];
  for (const clip of clips) {
    open = open.filter((other) => getEnd(other) > clip.start - tolerance);
    const before = open.find((other) => runsOn(other, clip, tolerance));
    if (before) {
      before.length = getEnd(clip) - before.start;
      before.fadeOut = clip.fadeOut;
    } else {
      const copy = { ...clip };
      joined.push(copy);
      open.push(copy);
    }
  }
  return joined;
}

function runsOn(before: Clip, clip: Clip, tolerance: number): boolean {
  const shift = clip.start - clip.offset - (before.start - before.offset);
  return (
    Math.abs(clip.start - getEnd(before)) < tolerance &&
    Math.abs(shift) < tolerance &&
    (clip.gainDb ?? 0) === (before.gainDb ?? 0) &&
    !before.fadeOut &&
    !clip.fadeIn
  );
}

function getEnd({ start, length }: Clip): number {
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
  const wanted = toSamples(getEnd(clip)) - start;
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
