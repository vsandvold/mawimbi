// Fades over a part of the song (spec 013, decision 3). A clip can only fade
// from or to silence, and no longer than it is. So where a track is in several
// pieces, those further away from the silence get steps of volume.

import {
  type Clip,
  getClipEnd,
  isReshaped,
  MAX_CLIP_GAIN_DB,
  MIN_CLIP_GAIN_DB,
  toSongTime,
} from '../tracks/clips';
import {
  getCut,
  type Part,
  slice,
  type Span,
  type Timing,
} from './arrangeParts';
import { createId, type NewId, tidy } from './operations';

export type FadeKind = 'in' | 'out';

/**
 * A fade in steps cuts a track where the level has changed by this much, which
 * nobody hears as a step. At every note, a fade over a whole song made a
 * thousand clips of each track.
 */
const STEP_DB = 0.5;
const STEP_SHARE = 1 - 10 ** (-STEP_DB / 20);
const MIN_STEP_S = 0.25;
/**
 * Of a fade in steps, this much at the silent end is one piece, which fades by
 * itself. Smaller ones would be softer than a clip can be. At the loud end it
 * is one as well, so that a fade in and a fade out have the same pieces.
 */
const SILENT_SHARE = 1 / 8;
/** A piece that is this close to the edge of the span reaches it. */
const NEAR_S = 0.1;
/** So that a fade that is taken back leaves no trace. */
const GAIN_DECIMALS = 3;

/** All of them fade as one, towards the end of the song or of the span. */
export function fadeParts(
  parts: readonly Part[],
  span: Span,
  kind: FadeKind,
  timing: Timing,
  newId: NewId = createId,
): (Clip[] | null)[] {
  const songEnd = getSongEnd(parts);
  return parts.map((part) => {
    const limited = fitToPart(part, span, songEnd, timing);
    const isWhole = canFadeAsOne(part, limited);
    const cuts = isWhole ? NO_CUTS : getStepCuts(part, limited);
    const pieces = cutForFade(part, limited, cuts, newId);
    const faded = pieces.map((clip) => {
      if (!isInside(clip, limited)) return clip;
      const { fadeIn, fadeOut, ...rest } = clip;
      const seconds = getClipEnd(clip) - clip.start;
      const isAtEdge = reachesSilence(clip, limited, kind);
      const kept = kind === 'in' ? { fadeOut } : { fadeIn };
      const fade = kind === 'in' ? { fadeIn: seconds } : { fadeOut: seconds };
      return withGain(
        { ...rest, ...kept, ...(isAtEdge ? fade : {}) },
        getRampDb(clip, limited, kind),
      );
    });
    return tidy(faded.map(withoutEmpty), part.recording);
  });
}

/** Undoes `fadeParts` for the same span. */
export function unfadeParts(
  parts: readonly Part[],
  span: Span,
  kind: FadeKind,
  timing: Timing,
): (Clip[] | null)[] {
  const songEnd = getSongEnd(parts);
  return parts.map((part) => {
    const limited = fitToPart(part, span, songEnd, timing);
    // One that is silent before the others are is softer, but has no fade.
    const isOver = !part.clips.some((c) => reachesSilence(c, limited, kind));
    if (!isOver && !isPartFaded(part, limited, kind)) {
      return tidy([...part.clips], part.recording);
    }
    const plain = part.clips.map((clip) => {
      const end = getClipEnd(clip);
      const { fadeIn, fadeOut, ...rest } = clip;
      if (reachesSilence(clip, limited, kind)) {
        const isLonger =
          kind === 'in'
            ? end > limited.end + NEAR_S
            : clip.start < limited.start - NEAR_S;
        const kept = kind === 'in' ? { fadeOut } : { fadeIn };
        const db = isLonger ? 0 : -getRampDb(clip, limited, kind);
        return withoutEmpty(withGain({ ...rest, ...kept }, db));
      }
      const isSofter = !isOver || (clip.gainDb ?? 0) < 0;
      return isInside(clip, limited) && isSofter
        ? withGain(clip, -getRampDb(clip, limited, kind))
        : clip;
    });
    return tidy(plain, part.recording);
  });
}

export function isFaded(
  parts: readonly Part[],
  span: Span,
  kind: FadeKind,
  timing: Timing,
): boolean {
  const songEnd = getSongEnd(parts);
  return parts.some((part) =>
    isPartFaded(part, fitToPart(part, span, songEnd, timing), kind),
  );
}

function isPartFaded({ clips }: Part, span: Span, kind: FadeKind): boolean {
  const seconds = span.end - span.start;
  return clips.some((clip) => {
    const fade = (kind === 'in' ? clip.fadeIn : clip.fadeOut) ?? 0;
    const sounding = getClipEnd(clip) - clip.start;
    return (
      fade > 0 &&
      reachesSilence(clip, span, kind) &&
      fade >= Math.min(seconds, sounding) - NEAR_S
    );
  });
}

function getSongEnd(parts: readonly Part[]): number {
  return Math.max(0, ...parts.flatMap(({ clips }) => clips.map(getClipEnd)));
}

/** Nothing sounds after the song, so a fade has to be over by then. */
function fitToPart(
  { notes }: Part,
  { start, end }: Span,
  songEnd: number,
  timing: Timing,
): Span {
  const last = getCut(notes, end, timing);
  return {
    start: getCut(notes, start, timing),
    end: last >= songEnd - NEAR_S ? songEnd : last,
  };
}

function canFadeAsOne(part: Part, span: Span): boolean {
  const pieces = cutForFade(part, span, NO_CUTS, () => '');
  const inside = pieces.filter((clip) => isInside(clip, span));
  return (
    inside.length === 1 &&
    inside[0].start <= span.start + NEAR_S &&
    getClipEnd(inside[0]) >= span.end - NEAR_S
  );
}

/** Where a fade in steps is cut inside its span, in seconds of the song. */
type StepCuts = {
  atNotes: readonly number[];
  /** Where no note is near enough. */
  between: readonly number[];
};
const NO_CUTS: StepCuts = { atNotes: [], between: [] };

/**
 * They depend on the span and the notes alone. So a second fade over the same
 * span finds the pieces of the first, and either can be taken back.
 */
function getStepCuts({ notes }: Part, { start, end }: Span): StepCuts {
  const seconds = end - start;
  const silent = SILENT_SHARE * seconds;
  const last = end - silent;
  const beginnings = notes
    .filter((note) => !note.isRemoved)
    .map((note) => toSongTime(note, note.from))
    .sort((a, b) => a - b);
  const atNotes: number[] = [];
  const between: number[] = [];
  let after = start + silent / 2;
  let target = start + silent;
  while (after < last) {
    const note = beginnings.findLast((time) => time <= target && time > after);
    if (note === undefined) between.push(target);
    else atNotes.push(note);
    if (target >= last) break;
    const time = note ?? target;
    // The level of whichever fade is softer there.
    const level = Math.min(time - start, end - time);
    const step = Math.max(MIN_STEP_S, STEP_SHARE * level);
    after = time + step / 2;
    target = Math.min(last, time + step);
  }
  return { atNotes, between };
}

/** At the ends of the span, and inside it for a fade in steps. */
function cutForFade(
  { clips }: Part,
  { start, end }: Span,
  { atNotes, between }: StepCuts,
  newId: NewId,
): Clip[] {
  return clips.flatMap((clip) => {
    const cuts = [start, end, ...atNotes];
    // A new attack in the middle of a changed note would be heard.
    if (!isReshaped(clip)) cuts.push(...between);
    return cutAtTimes(clip, cuts, newId);
  });
}

function cutAtTimes(clip: Clip, times: number[], newId: NewId): Clip[] {
  const end = getClipEnd(clip);
  const pieces: Clip[] = [];
  let from = clip.start;
  for (const time of [...times.sort((a, b) => a - b), end]) {
    if (time <= from || time > end) continue;
    const isLast = time === end;
    // Too short a rest would be lost.
    if (!isLast && !slice(clip, { start: time, end })) continue;
    const piece = slice(clip, { start: from, end: time });
    if (!piece) continue;
    pieces.push(pieces.length > 0 ? { ...piece, id: newId() } : piece);
    from = time;
  }
  return pieces;
}

function isInside(clip: Clip, { start, end }: Span): boolean {
  const middle = (clip.start + getClipEnd(clip)) / 2;
  return middle > start && middle < end;
}

function reachesSilence(clip: Clip, span: Span, kind: FadeKind): boolean {
  return kind === 'in'
    ? Math.abs(clip.start - span.start) < NEAR_S
    : Math.abs(getClipEnd(clip) - span.end) < NEAR_S;
}

/**
 * The level of a piece. One that fades itself has the level that it begins or
 * ends with, any other the one in its middle.
 */
function getRampDb(clip: Clip, span: Span, kind: FadeKind): number {
  const end = getClipEnd(clip);
  const isAtEdge = reachesSilence(clip, span, kind);
  const loudest = kind === 'in' ? end : clip.start;
  const time = isAtEdge ? loudest : (clip.start + end) / 2;
  const share = (time - span.start) / (span.end - span.start);
  const level = Math.min(1, kind === 'in' ? share : 1 - share);
  if (1 - level < NEAR_S / (span.end - span.start)) return 0;
  return level > 0 ? 20 * Math.log10(level) : MIN_CLIP_GAIN_DB;
}

function withGain(clip: Clip, changeDb: number): Clip {
  const { gainDb = 0, ...rest } = clip;
  const wanted = Number((gainDb + changeDb).toFixed(GAIN_DECIMALS));
  const limited = Math.min(
    MAX_CLIP_GAIN_DB,
    Math.max(MIN_CLIP_GAIN_DB, wanted),
  );
  return limited === 0 ? rest : { ...rest, gainDb: limited };
}

function withoutEmpty(clip: Clip): Clip {
  const { fadeIn, fadeOut, ...rest } = clip;
  return {
    ...rest,
    ...(fadeIn ? { fadeIn } : {}),
    ...(fadeOut ? { fadeOut } : {}),
  };
}
