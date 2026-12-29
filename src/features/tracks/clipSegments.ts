// Turns the clips of a track into what is played: whole samples, joined where
// the recording simply runs on, and with a short fade at every other edge.

import * as Tone from 'tone';
import {
  getClipEnd,
  isRendered,
  joinClips,
  type Clip,
  type SendEffectId,
} from './clips';
import { getMixLevels, mapEchoAmount, mapSpaceAmount } from './EffectsChain';

/** Short enough not to be heard as a fade, long enough not to click. */
export const EDGE_FADE_SECONDS = 0.01;
/** Rounding, here or in a decoder, can move the end of a recording by one. */
const END_TOLERANCE_SAMPLES = 1;

/** All in samples, but for `gain`, which is a factor. */
export type Segment = {
  /** In the song. */
  start: number;
  /** In the recording, or in `piece`. */
  offset: number;
  length: number;
  fadeIn: number;
  fadeOut: number;
  gain: number;
  /** How much of it goes into the echo and the reverb, as factors. */
  sends: Record<SendEffectId, number>;
  /** The key of the rendered piece to play instead of the recording. */
  piece?: string;
};

/** Clips that sound the same but for their volume have the same key. */
export function getPieceKey({
  offset,
  length,
  semitones = 0,
  stretch = 1,
  crush = 0,
  tone = 0,
}: Clip): string {
  return [offset, length, semitones, stretch, crush, tone].join();
}

/**
 * Those that are played as one. A cut that nothing was done about is then not
 * heard, whatever the browser does. `clips` have to be in order.
 */
export function joinForPlaying(clips: Clip[], sampleRate: number): Clip[] {
  return joinClips(clips, 0.5 / sampleRate);
}

/**
 * What to play of a recording of `recordingLength` samples, in the order of
 * its beginning. `clips` have to be in that order as well.
 */
export function toSegments(
  clips: Clip[],
  recordingLength: number,
  sampleRate: number,
): Segment[] {
  return joinForPlaying(clips, sampleRate)
    .map((clip) =>
      isRendered(clip)
        ? toPieceSegment(clip, sampleRate)
        : toSegment(clip, recordingLength, sampleRate),
    )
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
    sends: getSends(clip),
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

/** A piece is rendered with what it needs to play on under the next clip. */
function toPieceSegment(clip: Clip, sampleRate: number): Segment {
  const toSamples = (seconds: number) => Math.round(seconds * sampleRate);
  const edgeFade = toSamples(EDGE_FADE_SECONDS);
  const start = toSamples(clip.start);
  const length = toSamples(getClipEnd(clip)) - start;
  const { fadeIn = 0, fadeOut = 0 } = clip;
  const startFade = clip.offset > 0 ? edgeFade : 0;
  return {
    start,
    offset: 0,
    length: fadeOut ? length : length + edgeFade,
    fadeIn: Math.min(fadeIn ? toSamples(fadeIn) : startFade, length),
    fadeOut: Math.min(fadeOut ? toSamples(fadeOut) : edgeFade, length),
    gain: Tone.dbToGain(clip.gainDb ?? 0),
    sends: getSends(clip),
    piece: getPieceKey(clip),
  };
}

/**
 * As loud as the same amount makes it on a whole track. The part itself is not
 * turned down for it, or it would step back behind its neighbours.
 */
function getSends({ echo = 0, space = 0 }: Clip): Record<SendEffectId, number> {
  return {
    echo: getMixLevels(mapEchoAmount(echo).wet).wet,
    space: getMixLevels(mapSpaceAmount(space).wet).wet,
  };
}
