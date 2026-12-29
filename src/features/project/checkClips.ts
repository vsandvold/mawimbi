import {
  MAX_CLIP_GAIN_DB,
  MAX_CLIPS,
  MAX_CLIP_EFFECT,
  MAX_STRETCH,
  MIN_CLIP_GAIN_DB,
  MIN_CLIP_SECONDS,
  MIN_STRETCH,
  type Clip,
} from '../tracks/clips';
import { MAX_SEMITONES, MIN_SEMITONES } from '../tracks/pitch';

/** Adding up fractions is not exact. */
const TOLERANCE_SECONDS = 1e-6;
// Typed so that a new field of a clip has to be added.
const FIELDS: Record<keyof Clip, true> = {
  id: true,
  start: true,
  offset: true,
  length: true,
  fadeIn: true,
  fadeOut: true,
  gainDb: true,
  semitones: true,
  stretch: true,
  crush: true,
  tone: true,
  echo: true,
  space: true,
};

/**
 * Why `clips` cannot be the clips of a recording of `duration` seconds, or
 * `null` if they can. An empty list is a silent track.
 */
export function checkClips(clips: unknown, duration: unknown): string | null {
  if (typeof duration !== 'number') {
    return 'The length of this recording is not known yet';
  }
  if (!Array.isArray(clips)) return 'clips must be a list';
  if (clips.length > MAX_CLIPS) {
    return `A track can have at most ${MAX_CLIPS} clips`;
  }
  const ids = new Set<unknown>();
  let lastStart = 0;
  for (const [index, clip] of clips.entries()) {
    const reason = checkClip(clip, duration);
    if (reason !== null) return `Clip ${index + 1}: ${reason}`;
    const { id, start } = clip as Clip;
    if (ids.has(id)) return `Clip ${index + 1}: id is taken`;
    if (start < lastStart) return 'clips must be in the order of their start';
    ids.add(id);
    lastStart = start;
  }
  return null;
}

function checkClip(clip: unknown, duration: number): string | null {
  if (typeof clip !== 'object' || clip === null) return 'must be an object';
  // Ignored, it would sound different from what was asked for.
  const unknownField = Object.keys(clip).find(
    (key) => !Object.hasOwn(FIELDS, key),
  );
  if (unknownField) return `${unknownField} is not known`;

  const { id, start, offset, length, ...rest } = clip as Record<
    keyof Clip,
    unknown
  >;
  const { fadeIn, fadeOut, gainDb, semitones, stretch } = rest;
  const { crush, tone, echo, space } = rest;
  if (typeof id !== 'string' || id === '') return 'id must be a text';
  const reason =
    checkRange('start', start, 0, Infinity) ??
    checkRange('offset', offset, 0, duration) ??
    checkRange('length', length, MIN_CLIP_SECONDS, duration);
  if (reason !== null) return reason;
  if ((offset as number) + (length as number) > duration + TOLERANCE_SECONDS) {
    return 'it goes beyond the end of the recording';
  }
  if (semitones !== undefined && !Number.isInteger(semitones)) {
    return 'semitones must be a whole number';
  }
  const badStretch = checkOptional(
    'stretch',
    stretch,
    MIN_STRETCH,
    MAX_STRETCH,
  );
  if (badStretch !== null) return badStretch;
  const soundingLength =
    (length as number) * ((stretch as number | undefined) ?? 1);
  return (
    checkOptional('semitones', semitones, MIN_SEMITONES, MAX_SEMITONES) ??
    checkOptional('fadeIn', fadeIn, 0, soundingLength) ??
    checkOptional('fadeOut', fadeOut, 0, soundingLength) ??
    checkOptional('gainDb', gainDb, MIN_CLIP_GAIN_DB, MAX_CLIP_GAIN_DB) ??
    checkOptional('crush', crush, 0, MAX_CLIP_EFFECT) ??
    checkOptional('tone', tone, 0, MAX_CLIP_EFFECT) ??
    checkOptional('echo', echo, 0, MAX_CLIP_EFFECT) ??
    checkOptional('space', space, 0, MAX_CLIP_EFFECT)
  );
}

function checkOptional(
  name: string,
  value: unknown,
  min: number,
  max: number,
): string | null {
  return value === undefined ? null : checkRange(name, value, min, max);
}

function checkRange(
  name: string,
  value: unknown,
  min: number,
  max: number,
): string | null {
  const isInRange =
    typeof value === 'number' &&
    Number.isFinite(value) &&
    // Times before the song or the recording are never right.
    value >= (min > 0 ? min - TOLERANCE_SECONDS : min) &&
    value <= max + TOLERANCE_SECONDS;
  if (isInRange) return null;
  return max === Infinity
    ? `${name} must be a number from ${min}`
    : `${name} must be a number from ${min} to ${max}`;
}
