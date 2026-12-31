// Fades, and what becomes of them when the song or a track is rearranged (spec
// 015, decision 3). A fade that lies in what is moved goes along. One that is
// longer stays, and gets shorter or longer with the song.

import { type Clip, getClipEnd, getClips } from '../tracks/clips';
import {
  type CurvePoint,
  type Curves,
  getCurvePoints,
  type Ramp,
  type TrackCurvePoints,
} from '../tracks/curves';
import { type Track } from '../tracks/types';
import { getCut, type Part, type Span, type Timing } from './arrangeParts';
import { getSongEnd } from './getSongGrid';
import { createId, type NewId } from './operations';
import { CUT_LEAD_S } from './placedNotes';

export type FadeKind = 'in' | 'out';
type Setting = keyof Curves;

/** Times this close to each other are meant to be the same. */
const NEAR_S = 0.1;
/** Of a short part, so that its beginning is never taken for its end. */
const NEAR_SHARE = 0.25;
/** What is left of a fade when time is taken out has to be worth it. */
const MIN_RAMP_S = 0.05;

export function getTrackCurvePoints(
  track: Pick<Track, 'startTime' | 'duration' | 'clips' | 'curves'>,
): TrackCurvePoints {
  const { volume = [], partVolume = [] } = track.curves ?? {};
  const isPlain = volume.length + partVolume.length === 0;
  const end = isPlain ? 0 : getClipsEnd(getClips(track));
  return {
    volume: getCurvePoints(volume, end),
    partVolume: getCurvePoints(partVolume, end),
  };
}

export function getMixCurvePoints(
  mixCurves: Curves | undefined,
  tracks: Track[],
): CurvePoint[] {
  return getCurvePoints(mixCurves?.volume ?? [], getSongEnd(tracks));
}

/** Where a fade of a part of the mix goes: on the beats, just before them. */
export function getMixFadeSpan({ start, end }: Span, songEnd: number): Span {
  const isLast = end >= songEnd - NEAR_S;
  return {
    start: Math.max(0, start - CUT_LEAD_S),
    end: isLast ? songEnd : end - CUT_LEAD_S,
  };
}

/** In a track, it begins and ends where its own notes do. */
export function getTrackFadeSpan(
  { clips, notes }: Part,
  { start, end }: Span,
  timing: Timing,
): Span {
  const last = getCut(notes, end, timing);
  const trackEnd = getClipsEnd(clips);
  return {
    start: getCut(notes, start, timing),
    end: last >= trackEnd - NEAR_S ? trackEnd : last,
  };
}

/** Takes the place of one to or from silence at the same time. */
export function addFade(
  curves: Curves | null | undefined,
  setting: Setting,
  { start, end }: Span,
  kind: FadeKind,
  newId: NewId = createId,
): Curves | null {
  if (end - start < MIN_RAMP_S) return curves ?? null;
  return setFade(curves, setting, { start, end }, kind, end - start, newId);
}

/** From the beginning of a part, or up to its end. With 0 s, there is none. */
export function setFade(
  curves: Curves | null | undefined,
  setting: Setting,
  { start, end }: Span,
  kind: FadeKind,
  seconds: number,
  newId: NewId = createId,
): Curves | null {
  const isIn = kind === 'in';
  const others = (curves?.[setting] ?? []).filter(
    (ramp) => !isFadeAtEdge(ramp, { start, end }, kind),
  );
  const levels = isIn ? { from: 0, to: 1 } : { from: 1, to: 0 };
  // Exactly the part if it is all of it, and not off by a rounding error.
  const isAll = seconds >= end - start;
  const span = {
    start: isIn || isAll ? start : end - seconds,
    end: !isIn || isAll ? end : start + seconds,
  };
  return withRamps(curves, setting, [
    ...others,
    { id: newId(), ...span, ...levels },
  ]);
}

/**
 * In seconds. One that goes on beyond the part is not its own, and counts as
 * none.
 */
export function getFadeSeconds(
  curves: Curves | null | undefined,
  setting: Setting,
  span: Span,
  kind: FadeKind,
): number {
  const near = getNear(span);
  const own = (curves?.[setting] ?? []).filter(
    (ramp) =>
      isFadeAtEdge(ramp, span, kind) &&
      ramp.start >= span.start - near &&
      ramp.end <= span.end + near,
  );
  const lengths = own.map(({ start, end }) => end - start);
  return Math.min(span.end - span.start, Math.max(0, ...lengths));
}

/** Of one kind or both, whatever lies in the span or reaches over all of it. */
export function clearFades(
  curves: Curves | null | undefined,
  span: Span,
  kind: FadeKind | null,
): Curves | null {
  return mapRamps(curves, (ramps) =>
    ramps.filter(
      (ramp) =>
        (kind !== null && !isFade(ramp, kind)) ||
        Math.min(ramp.end, span.end) - Math.max(ramp.start, span.start) <
          MIN_RAMP_S,
    ),
  );
}

// What `arrangeSong` does to the clips, for the fades of a track or the mix.

export function removeTimeOfCurves(
  curves: Curves | null | undefined,
  span: Span,
): Curves | null {
  const { start, end } = span;
  const near = getNear(span);
  const length = end - start;
  const moveStart = (time: number) =>
    time >= end - near ? time - length : Math.min(time, start);
  const moveEnd = (time: number) =>
    time <= end + near ? Math.min(time, start) : time - length;
  return mapRamps(curves, (ramps) =>
    ramps
      .filter((ramp) => !isInside(ramp, span))
      .map((ramp) => moveEnds(ramp, moveStart(ramp.start), moveEnd(ramp.end))),
  );
}

export function repeatTimeOfCurves(
  curves: Curves | null | undefined,
  span: Span,
  times: number,
  newId: NewId = createId,
): Curves | null {
  const length = span.end - span.start;
  const shifts = Array.from({ length: times }, (_, i) => (i + 1) * length);
  return mapRamps(curves, (ramps) => [
    ...ramps.map((ramp) => makeRoom(ramp, span.end, times * length)),
    ...copyInside(ramps, span, shifts, newId),
  ]);
}

export function copyTimeOfCurves(
  curves: Curves | null | undefined,
  span: Span,
  to: number,
  newId: NewId = createId,
): Curves | null {
  return pasteTimeOfCurves(curves, curves, span, to, newId);
}

/** `copied` are those of the song as it was when the span was copied. */
export function pasteTimeOfCurves(
  curves: Curves | null | undefined,
  copied: Curves | null | undefined,
  span: Span,
  to: number,
  newId: NewId = createId,
): Curves | null {
  return mapRamps(curves ?? {}, (ramps, setting) => [
    ...ramps.map((ramp) => makeRoom(ramp, to, span.end - span.start)),
    ...copyInside(copied?.[setting] ?? [], span, [to - span.start], newId),
  ]);
}

export function moveTimeOfCurves(
  curves: Curves | null | undefined,
  span: Span,
  to: number,
): Curves | null {
  const { start, end } = span;
  if (to >= start && to <= end) return curves ?? null;
  const isEarlier = to < start;
  const between = isEarlier
    ? { start: to, end: start }
    : { start: end, end: to };
  const shift = isEarlier ? to - start : to - end;
  const makesWay = isEarlier ? end - start : start - end;
  return mapRamps(curves, (ramps) =>
    ramps.map((ramp) => {
      if (isInside(ramp, span)) return shiftRamp(ramp, shift);
      return isInside(ramp, between) ? shiftRamp(ramp, makesWay) : ramp;
    }),
  );
}

// What `arrangeTrack` and `operations` do to a part of one track. The rest of
// it stays, and so do its fades.

type PlaceOptions = {
  shift: number;
  isCopy: boolean;
  /** Joins what is there. Otherwise, that gives way. */
  isAdded: boolean;
};

export function placeCurves(
  curves: Curves | null | undefined,
  span: Span,
  { shift, isCopy, isAdded }: PlaceOptions,
  newId: NewId = createId,
): Curves | null {
  const target = { start: span.start + shift, end: span.end + shift };
  return mapRamps(curves, (ramps) => {
    const rest = ramps.filter(
      (ramp) =>
        (isCopy || !isInside(ramp, span)) &&
        (isAdded || !isInside(ramp, target)),
    );
    const placed = isCopy
      ? copyInside(ramps, span, [shift], newId)
      : ramps
          .filter((ramp) => isInside(ramp, span))
          .map((ramp) => shiftRamp(ramp, shift));
    return [...rest, ...placed];
  });
}

/** Of a part that was copied, with the fades that it had then. */
export function pasteCurves(
  curves: Curves | null | undefined,
  copied: Curves | null | undefined,
  span: Span,
  { shift, isAdded }: Omit<PlaceOptions, 'isCopy'>,
  newId: NewId = createId,
): Curves | null {
  const target = { start: span.start + shift, end: span.end + shift };
  return mapRamps(curves ?? {}, (ramps, setting) => [
    ...ramps.filter((ramp) => isAdded || !isInside(ramp, target)),
    ...copyInside(copied?.[setting] ?? [], span, [shift], newId),
  ]);
}

/** Copies follow the span, in place of what is there. */
export function repeatCurves(
  curves: Curves | null | undefined,
  span: Span,
  length: number,
  times: number,
  newId: NewId = createId,
): Curves | null {
  const shifts = Array.from({ length: times }, (_, i) => (i + 1) * length);
  const target = { start: span.end, end: span.end + times * length };
  return mapRamps(curves, (ramps) => [
    ...ramps.filter((ramp) => isInside(ramp, span) || !isInside(ramp, target)),
    ...copyInside(ramps, span, shifts, newId),
  ]);
}

export function clearCurves(
  curves: Curves | null | undefined,
  span: Span,
): Curves | null {
  return mapRamps(curves, (ramps) =>
    ramps.filter((ramp) => !isInside(ramp, span)),
  );
}

/** So that a note that gets longer still ends in silence. */
export function stretchCurves(
  curves: Curves | null | undefined,
  span: Span,
  factor: number,
): Curves | null {
  const move = (time: number) => span.start + (time - span.start) * factor;
  return mapRamps(curves, (ramps) =>
    ramps.map((ramp) =>
      isInside(ramp, span)
        ? moveEnds(ramp, Math.max(0, move(ramp.start)), move(ramp.end))
        : ramp,
    ),
  );
}

/** A fade at the beginning or end of a track stays there. */
export function trimCurves(
  curves: Curves | null | undefined,
  before: Span,
  after: Span,
): Curves | null {
  const later = after.start - before.start;
  const longer = after.end - before.end;
  return mapRamps(curves, (ramps) =>
    ramps
      .map((ramp) => {
        const isFirst = Math.abs(ramp.start - before.start) < NEAR_S;
        const isLast = Math.abs(ramp.end - before.end) < NEAR_S;
        if (isFirst && isLast) return moveEnds(ramp, after.start, after.end);
        if (isFirst) return shiftRamp(ramp, later);
        return isLast ? shiftRamp(ramp, longer) : ramp;
      })
      .map((ramp) =>
        moveEnds(
          ramp,
          Math.max(ramp.start, Math.min(after.start, ramp.end)),
          Math.min(ramp.end, Math.max(after.end, ramp.start)),
        ),
      ),
  );
}

/** Of what the clips play. */
export function getClipsSpan(clips: readonly Clip[]): Span {
  return {
    start: Math.min(...clips.map(({ start }) => start)),
    end: getClipsEnd(clips),
  };
}

function getClipsEnd(clips: readonly Clip[]): number {
  return clips.reduce((end, clip) => Math.max(end, getClipEnd(clip)), 0);
}

function mapRamps(
  curves: Curves | null | undefined,
  change: (ramps: readonly Ramp[], setting: Setting) => Ramp[],
): Curves | null {
  if (!curves) return null;
  const { volume = [], partVolume = [] } = curves;
  const changed = withRamps(curves, 'volume', change(volume, 'volume'));
  const both = withRamps(
    changed,
    'partVolume',
    change(partVolume, 'partVolume'),
  );
  return both && Object.keys(both).length > 0 ? both : null;
}

/** The same object if they are, so that nothing has to be stored. */
function withRamps(
  curves: Curves | null | undefined,
  setting: Setting,
  ramps: Ramp[],
): Curves | null {
  const before = curves?.[setting] ?? [];
  const kept = ramps
    .filter(({ start, end }) => end - start >= MIN_RAMP_S)
    .sort((a, b) => a.start - b.start);
  const isSame =
    kept.length === before.length &&
    kept.every((ramp, i) => ramp === before[i]);
  if (isSame) return curves ?? null;
  const others = { ...curves };
  delete others[setting];
  const changed = kept.length > 0 ? { ...others, [setting]: kept } : others;
  return Object.keys(changed).length > 0 ? changed : null;
}

function isFade({ from, to }: Ramp, kind: FadeKind): boolean {
  return kind === 'in' ? from < to : from > to;
}

/** Silent where the span begins, or where it ends. */
function isFadeAtEdge(ramp: Ramp, span: Span, kind: FadeKind): boolean {
  if (!isFade(ramp, kind)) return false;
  return kind === 'in'
    ? isNear(ramp.start, span.start, span)
    : isNear(ramp.end, span.end, span);
}

function getNear({ start, end }: Span): number {
  return Math.min(NEAR_S, NEAR_SHARE * (end - start));
}

function isNear(a: number, b: number, span: Span): boolean {
  return Math.abs(a - b) <= getNear(span);
}

/** Notes begin a little before or after the beat that a part is cut at. */
function isInside(ramp: Ramp, span: Span): boolean {
  const near = getNear(ramp);
  return ramp.start >= span.start - near && ramp.end <= span.end + near;
}

/** For `seconds` that are put in at `time`. */
function makeRoom(ramp: Ramp, time: number, seconds: number): Ramp {
  const near = getNear(ramp);
  if (ramp.end <= time + near) return ramp;
  return ramp.start >= time - near
    ? shiftRamp(ramp, seconds)
    : moveEnds(ramp, ramp.start, ramp.end + seconds);
}

function copyInside(
  ramps: readonly Ramp[],
  span: Span,
  shifts: readonly number[],
  newId: NewId,
): Ramp[] {
  const inside = ramps.filter((ramp) => isInside(ramp, span));
  return shifts.flatMap((shift) =>
    inside.map((ramp) => ({ ...shiftRamp(ramp, shift), id: newId() })),
  );
}

function shiftRamp(ramp: Ramp, seconds: number): Ramp {
  if (seconds === 0) return ramp;
  const shift = Math.max(seconds, -ramp.start);
  return { ...ramp, start: ramp.start + shift, end: ramp.end + shift };
}

function moveEnds(ramp: Ramp, start: number, end: number): Ramp {
  return start === ramp.start && end === ramp.end
    ? ramp
    : { ...ramp, start, end };
}
