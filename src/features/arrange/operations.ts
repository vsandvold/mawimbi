// What the edit sheet does to the clips of a track (spec 013). Every function
// takes clips and returns new ones: in order, inside the recording and without
// needless cuts. `null` stands for the recording as it was, never edited.

import {
  type Clip,
  getClipEnd,
  getShift,
  joinClips,
  MAX_CLIP_GAIN_DB,
  MIN_CLIP_GAIN_DB,
  MIN_CLIP_SECONDS,
} from '../tracks/clips';
import { isPieceOf, isSameShift, type NoteSpan } from './placedNotes';

/** The recording, and where it was placed in the song. */
export type Recording = { duration: number; homeShift: number };
export type NewId = () => string;

/** Less than one sample, more than what adding up fractions brings. */
const JOIN_TOLERANCE_S = 1e-5;
/** Notes can be exactly as far apart as a clip has to be long. */
const ROUNDING_S = 1e-6;

export function removeNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(clips, spans, () => null, recording, newId);
}

/** Puts back what was recorded there, where it was and as loud as it was. */
export function restoreNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  const home = spans.map((span) => ({ ...span, shift: recording.homeShift }));
  const others = cutAtSpans(clips, home, newId).filter(
    (clip) => !isPieceOf(clip, home),
  );
  const restored = home.map(({ from, to, shift }) => ({
    id: newId(),
    start: from + shift,
    offset: from,
    length: to - from,
  }));
  return tidy([...others, ...restored], recording);
}

export function changeGain(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  changeDb: number,
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(
    clips,
    spans,
    (clip) => withGain(clip, (clip.gainDb ?? 0) + changeDb),
    recording,
    newId,
  );
}

/** Later if `seconds` is positive. Nothing begins before the song does. */
export function moveNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  seconds: number,
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  const moved = limitMove(clips, spans, seconds);
  return changeNotes(
    clips,
    spans,
    (clip) => ({ ...clip, start: Math.max(0, clip.start + moved) }),
    recording,
    newId,
  );
}

/** How far they can go of `seconds`. */
export function limitMove(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  seconds: number,
): number {
  const starts = clips.flatMap((clip) =>
    spans
      .filter(
        ({ from, to, shift }) =>
          isSameShift(getShift(clip), shift) &&
          clip.start < to + shift &&
          getClipEnd(clip) > from + shift,
      )
      .map(({ from, shift }) => Math.max(clip.start, from + shift)),
  );
  return Math.max(seconds, -Math.max(0, Math.min(...starts)));
}

function changeNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  change: (clip: Clip) => Clip | null,
  recording: Recording,
  newId: NewId,
): Clip[] | null {
  const changed = cutAtSpans(clips, spans, newId).flatMap((clip) => {
    const result = isPieceOf(clip, spans) ? change(clip) : clip;
    return result ? [result] : [];
  });
  return tidy(changed, recording);
}

/** So that each piece is inside one of the spans or outside all of them. */
function cutAtSpans(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  newId: NewId,
): Clip[] {
  return clips.flatMap((clip) => {
    const shift = getShift(clip);
    const edges = spans
      .filter((span) => isSameShift(span.shift, shift))
      .flatMap(({ from, to }) => [from, to]);
    const pieces = [clip];
    for (const edge of [...new Set(edges)].sort((a, b) => a - b)) {
      pieces.push(...cutAt(pieces.pop()!, edge, newId));
    }
    return pieces;
  });
}

/** `time` is in the recording. */
function cutAt(clip: Clip, time: number, newId: NewId): Clip[] {
  const { fadeIn, fadeOut, ...rest } = clip;
  const length = time - clip.offset;
  const remaining = clip.length - length;
  const shortest = MIN_CLIP_SECONDS - ROUNDING_S;
  if (length < shortest || remaining < shortest) return [clip];
  const left: Clip = { ...rest, length };
  const right: Clip = {
    ...rest,
    id: newId(),
    start: clip.start + length,
    offset: time,
    length: remaining,
  };
  if (fadeIn) left.fadeIn = Math.min(fadeIn, length);
  if (fadeOut) right.fadeOut = Math.min(fadeOut, remaining);
  return [left, right];
}

function withGain(clip: Clip, gainDb: number): Clip {
  const { gainDb: before, ...rest } = clip;
  void before;
  const limited = Math.min(
    MAX_CLIP_GAIN_DB,
    Math.max(MIN_CLIP_GAIN_DB, gainDb),
  );
  return limited === 0 ? rest : { ...rest, gainDb: limited };
}

function tidy(clips: Clip[], recording: Recording): Clip[] | null {
  const inOrder = [...clips].sort((a, b) => a.start - b.start);
  const joined = joinClips(inOrder, JOIN_TOLERANCE_S);
  return isUntouched(joined, recording) ? null : joined;
}

function isUntouched(
  clips: readonly Clip[],
  { duration, homeShift }: Recording,
): boolean {
  const [{ start, offset, length, gainDb, fadeIn, fadeOut } = NO_CLIP] = clips;
  return (
    clips.length === 1 &&
    offset < JOIN_TOLERANCE_S &&
    Math.abs(length - duration) < JOIN_TOLERANCE_S &&
    Math.abs(start - homeShift) < JOIN_TOLERANCE_S &&
    !gainDb &&
    !fadeIn &&
    !fadeOut
  );
}

const NO_CLIP: Clip = { id: '', start: 0, offset: 0, length: 0 };

function createId(): string {
  return crypto.randomUUID();
}
