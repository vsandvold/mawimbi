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
  /** Of the recording. In the song it lasts `stretch` times as long. */
  length: number;
  /** From silence, at most as long as the clip. */
  fadeIn?: number;
  /** To silence, at most as long as the clip. */
  fadeOut?: number;
  gainDb?: number;
  /** Higher if positive, on top of the pitch of the track. */
  semitones?: number;
  stretch?: number;
  /** Effects of its own, from 0 to 100, before those of the track. */
  crush?: number;
  tone?: number;
  echo?: number;
  space?: number;
};

/** Worked into its sound beforehand, so they cost nothing while it plays. */
const RENDERED_EFFECTS = ['crush', 'tone'] as const;
/** Shared with other clips, because they sound on after it. */
export const SEND_EFFECTS = ['echo', 'space'] as const;
export type SendEffectId = (typeof SEND_EFFECTS)[number];
export const CLIP_EFFECTS = [...RENDERED_EFFECTS, ...SEND_EFFECTS] as const;
export type ClipEffectId = (typeof CLIP_EFFECTS)[number];
export const MAX_CLIP_EFFECT = 100;

export const MIN_CLIP_SECONDS = 0.05;
export const MAX_CLIPS = 2000;
export const MIN_CLIP_GAIN_DB = -24;
export const MAX_CLIP_GAIN_DB = 9;
export const MIN_STRETCH = 0.5;
export const MAX_STRETCH = 2;

const WHOLE_RECORDING_ID = 'recording';

type Timing = Pick<Clip, 'start' | 'offset' | 'length' | 'stretch'>;

export function getClipEnd({ start, length, stretch = 1 }: Timing): number {
  return start + length * stretch;
}

/**
 * How times in the recording become those in the song where they are heard:
 * `time * stretch + shift`. The same for all pieces that a clip is cut into.
 */
export type Placement = { shift: number; stretch: number };

export function getPlacement({
  start,
  offset,
  stretch = 1,
}: Timing): Placement {
  return { shift: start - offset * stretch, stretch };
}

export function toSongTime(
  { shift, stretch }: Placement,
  recordingTime: number,
): number {
  return recordingTime * stretch + shift;
}

/** Whether it has a pitch or length of its own. */
export function isReshaped({ semitones = 0, stretch = 1 }: Clip): boolean {
  return semitones !== 0 || stretch !== 1;
}

/** Whether it needs a sound of its own instead of a part of the recording. */
export function isRendered(clip: Clip): boolean {
  return isReshaped(clip) || RENDERED_EFFECTS.some((id) => clip[id]);
}

/** Whether it has an effect of its own. */
export function hasEffect(clip: Clip): boolean {
  return CLIP_EFFECTS.some((effectId) => clip[effectId]);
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

/**
 * Makes one clip of those that are played as if they had never been cut. Those
 * at another pitch or length stay apart, so that each note keeps its attack.
 * `clips` have to be in the order of their start, and `tolerance` is in
 * seconds.
 */
export function joinClips(clips: readonly Clip[], tolerance: number): Clip[] {
  const joined: Clip[] = [];
  // Clips may overlap, so the one that is continued need not be the last.
  let open: Clip[] = [];
  for (const clip of clips) {
    open = open.filter((other) => getClipEnd(other) > clip.start - tolerance);
    const before = open.find((other) => runsOn(other, clip, tolerance));
    if (before) {
      before.length = getClipEnd(clip) - before.start;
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
  const shift = getPlacement(clip).shift - getPlacement(before).shift;
  return (
    !isReshaped(before) &&
    !isReshaped(clip) &&
    Math.abs(clip.start - getClipEnd(before)) < tolerance &&
    Math.abs(shift) < tolerance &&
    (clip.gainDb ?? 0) === (before.gainDb ?? 0) &&
    CLIP_EFFECTS.every((id) => (clip[id] ?? 0) === (before[id] ?? 0)) &&
    !before.fadeOut &&
    !clip.fadeIn
  );
}
