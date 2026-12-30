// What the edit sheet does to the clips of a track (spec 013). Every function
// takes clips and returns new ones: in order, inside the recording and without
// needless cuts. `null` stands for the recording as it was, never edited.

import {
  type Clip,
  type ClipEffectId,
  hasEffect,
  isRendered,
  joinClips,
  MAX_CLIP_GAIN_DB,
  MAX_CLIP_EFFECT,
  MAX_STRETCH,
  MIN_CLIP_GAIN_DB,
  MIN_CLIP_SECONDS,
  MIN_STRETCH,
  toSongTime,
} from '../tracks/clips';
import { MAX_SEMITONES, MIN_SEMITONES } from '../tracks/pitch';
import {
  createPieceTest,
  createSpanFinder,
  isSamePlacement,
  type NoteSpan,
} from './placedNotes';

/** The recording, and where it was placed in the song. */
export type Recording = { duration: number; homeShift: number };
export type NewId = () => string;

/** Less than one sample, more than what adding up fractions brings. */
const JOIN_TOLERANCE_S = 1e-5;
/** Notes can be exactly as far apart as a clip has to be long. */
const ROUNDING_S = 1e-6;
/** Longer and shorter again is as long as before. */
const STRETCH_ROUNDING = 1e-9;

export function removeNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(clips, spans, () => null, recording, newId);
}

/**
 * Puts back what was recorded there, as it was. What is heard goes back to
 * where it was recorded, and what was taken out to where it is missing.
 */
export function restoreNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  const home = unique(
    spans.map((span) => ({
      ...span,
      shift: span.isRemoved ? span.shift : recording.homeShift,
      stretch: 1,
    })),
  );
  const replaced = [...spans, ...home];
  const isReplaced = createPieceTest(replaced);
  const others = cutAtSpans(clips, replaced, newId).filter(
    (clip) => !isReplaced(clip),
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

/** Higher if `semitones` is positive, on top of what the track has. */
export function changePitch(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  semitones: number,
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(
    clips,
    spans,
    (clip) => withPitch(clip, (clip.semitones ?? 0) + semitones),
    recording,
    newId,
  );
}

/** More if `change` is positive, on top of what each of them has. */
export function changeEffect(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  effectId: ClipEffectId,
  change: number,
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(
    clips,
    spans,
    (clip) => withEffect(clip, effectId, (clip[effectId] ?? 0) + change),
    recording,
    newId,
  );
}

/** The same for all of them, whatever each had. */
export function setEffect(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  effectId: ClipEffectId,
  amount: number,
  recording: Recording,
  newId: NewId = createId,
): Clip[] | null {
  return changeNotes(
    clips,
    spans,
    (clip) => withEffect(clip, effectId, amount),
    recording,
    newId,
  );
}

/** The most that any piece of the spans has. With that at 0, none has any. */
export function getEffect(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  effectId: ClipEffectId,
): number {
  const affected = clips.filter((clip) => clip[effectId]);
  const amounts = getPieces(affected, spans).map((clip) => clip[effectId] ?? 0);
  return Math.max(0, ...amounts);
}

/** That of the loudest piece of the spans, or `null` if they have none. */
export function getGain(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
): number | null {
  const gains = getPieces(clips, spans).map(({ gainDb = 0 }) => gainDb);
  return gains.length === 0 ? null : Math.max(...gains);
}

/** What the spans have of the clips. */
function getPieces(clips: readonly Clip[], spans: readonly NoteSpan[]): Clip[] {
  return cutAtSpans(clips, spans, () => '').filter(createPieceTest(spans));
}

/**
 * Makes notes `ratio` times as long, as far as all of them can be. They begin
 * where they did, and several go on in the same proportions. Nothing else
 * moves, so that the rest of the track stays with the band.
 *
 * `cuts` are times of the recording where notes begin. An attack is only kept
 * at the beginning of a clip.
 */
export function changeLength(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  ratio: number,
  recording: Recording,
  cuts: readonly number[] = [],
  newId: NewId = createId,
): Clip[] | null {
  const pieces = cutAtSpans(clips, spans, newId, cuts);
  const changed = new Set(pieces.filter(createPieceTest(spans)));
  const stretches = [...changed].map(({ stretch = 1 }) => stretch);
  const limited = Math.min(
    MAX_STRETCH / Math.max(...stretches),
    Math.max(MIN_STRETCH / Math.min(...stretches), ratio),
  );
  const begin = Math.min(...[...changed].map(({ start }) => start));
  return tidy(
    pieces.map((clip) =>
      changed.has(clip) ? withLength(clip, limited, begin) : clip,
    ),
    recording,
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
  const findSpans = createSpanFinder(spans);
  const starts = clips.flatMap((clip) =>
    findSpans(clip)
      .filter(
        (span) =>
          clip.offset < span.to && clip.offset + clip.length > span.from,
      )
      .map((span) => toSongTime(span, Math.max(clip.offset, span.from))),
  );
  return Math.max(seconds, -Math.max(0, Math.min(...starts)));
}

function unique(spans: NoteSpan[]): NoteSpan[] {
  const known = new Map<number, NoteSpan[]>();
  return spans.filter((span) => {
    const others = known.get(span.from) ?? [];
    if (others.some((other) => isSamePlacement(other, span))) return false;
    known.set(span.from, [...others, span]);
    return true;
  });
}

function changeNotes(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  change: (clip: Clip) => Clip | null,
  recording: Recording,
  newId: NewId,
): Clip[] | null {
  const isPiece = createPieceTest(spans);
  const changed = cutAtSpans(clips, spans, newId).flatMap((clip) => {
    const result = isPiece(clip) ? change(clip) : clip;
    return result ? [result] : [];
  });
  return tidy(changed, recording);
}

/**
 * So that each piece is inside one of the spans or outside all of them. Inside,
 * also at `cuts`.
 */
export function cutAtSpans(
  clips: readonly Clip[],
  spans: readonly NoteSpan[],
  newId: NewId,
  cuts: readonly number[] = [],
): Clip[] {
  const findSpans = createSpanFinder(spans);
  return clips.flatMap((clip) => {
    const edges = findSpans(clip).flatMap(({ from, to }) => [
      from,
      ...cuts.filter((cut) => cut > from && cut < to),
      to,
    ]);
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
  const { stretch = 1 } = clip;
  const left: Clip = { ...rest, length };
  const right: Clip = {
    ...rest,
    id: newId(),
    start: clip.start + length * stretch,
    offset: time,
    length: remaining,
  };
  if (fadeIn) left.fadeIn = Math.min(fadeIn, length * stretch);
  if (fadeOut) right.fadeOut = Math.min(fadeOut, remaining * stretch);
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

function withPitch(clip: Clip, semitones: number): Clip {
  const { semitones: before, ...rest } = clip;
  void before;
  const limited = Math.min(MAX_SEMITONES, Math.max(MIN_SEMITONES, semitones));
  return limited === 0 ? rest : { ...rest, semitones: limited };
}

function withEffect(clip: Clip, effectId: ClipEffectId, amount: number): Clip {
  const { [effectId]: before, ...rest } = clip;
  void before;
  const limited = Math.min(MAX_CLIP_EFFECT, Math.max(0, amount));
  return limited === 0 ? rest : { ...rest, [effectId]: limited };
}

/** Longer from `begin` on, which is a time in the song. */
function withLength(clip: Clip, ratio: number, begin: number): Clip {
  const { stretch: before = 1, fadeIn, fadeOut, ...rest } = clip;
  const stretch = before * ratio;
  const changed: Clip = {
    ...rest,
    start: begin + (clip.start - begin) * ratio,
  };
  if (fadeIn) changed.fadeIn = fadeIn * ratio;
  if (fadeOut) changed.fadeOut = fadeOut * ratio;
  if (Math.abs(stretch - 1) > STRETCH_ROUNDING) changed.stretch = stretch;
  return changed;
}

export function tidy(clips: Clip[], recording: Recording): Clip[] | null {
  const inOrder = [...clips].sort((a, b) => a.start - b.start);
  const joined = joinClips(inOrder, JOIN_TOLERANCE_S);
  return isUntouched(joined, recording) ? null : joined;
}

function isUntouched(
  clips: readonly Clip[],
  { duration, homeShift }: Recording,
): boolean {
  const [clip = NO_CLIP] = clips;
  const { start, offset, length, gainDb, fadeIn, fadeOut } = clip;
  return (
    clips.length === 1 &&
    offset < JOIN_TOLERANCE_S &&
    Math.abs(length - duration) < JOIN_TOLERANCE_S &&
    Math.abs(start - homeShift) < JOIN_TOLERANCE_S &&
    !gainDb &&
    !isRendered(clip) &&
    !hasEffect(clip) &&
    !fadeIn &&
    !fadeOut
  );
}

const NO_CLIP: Clip = { id: '', start: 0, offset: 0, length: 0 };

export function createId(): string {
  return crypto.randomUUID();
}
