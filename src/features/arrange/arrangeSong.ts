// What one does to a part of the song (spec 013, decision 3): all tracks at
// once, and time is taken out or put in, so the song gets shorter or longer.

import { type Clip, type ClipEffectId } from '../tracks/clips';
import {
  arrangeParts,
  layOut,
  moveToStart,
  type Part,
  type Span,
  type Stretch,
  type Timing,
  WHOLE_NOTE_BEATS,
} from './arrangeParts';
import { selectRange } from './arrangeTrack';
import { getSpans } from './noteSelection';
import {
  changeEffect,
  changeGain,
  getEffect,
  createId,
  getGain,
  type NewId,
} from './operations';

/** For each track in the order given, `null` for one that is as recorded. */
export type ArrangedClips = (Clip[] | null)[];

export function removeTime(
  parts: readonly Part[],
  { start, end }: Span,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  const stretches = [
    { start: 0, end: start, at: 0 },
    { start: end, end: Infinity, at: start },
  ];
  return arrangeParts(parts, stretches, timing, newId);
}

/** So many times more, right after itself. */
export function repeatTime(
  parts: readonly Part[],
  span: Span,
  times: number,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  const { end } = span;
  const length = end - span.start;
  const copies = Array.from({ length: times }, (_, i) =>
    take(span, end + i * length),
  );
  const stretches = [
    { start: 0, end, at: 0, ringBeats: WHOLE_NOTE_BEATS },
    ...copies,
    { start: end, end: Infinity, at: end + times * length },
  ];
  return arrangeParts(parts, stretches, timing, newId);
}

/** What was after `to` comes after the copy. */
export function copyTime(
  parts: readonly Part[],
  span: Span,
  to: number,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  const stretches = [
    { start: 0, end: to, at: 0 },
    take(span, to),
    { start: to, end: Infinity, at: to + span.end - span.start },
  ];
  return arrangeParts(parts, stretches, timing, newId);
}

/**
 * As `copyTime`, but of the song as it was when `span` was copied. `copied` has
 * its parts in the same order, and none for a track that was not there. With
 * `isAfter`, what ends at `to` is a part of its own.
 */
export function pasteTime(
  parts: readonly Part[],
  copied: readonly (Part | null)[],
  span: Span,
  { to, isAfter }: { to: number; isAfter: boolean },
  timing: Timing,
  newId: NewId = createId,
): ArrangedClips {
  const rest: Stretch[] = [
    // The last note of a part rings on into what comes after it.
    {
      start: 0,
      end: to,
      at: 0,
      ringBeats: isAfter ? WHOLE_NOTE_BEATS : undefined,
    },
    { start: to, end: Infinity, at: to + span.end - span.start },
  ];
  const arranged = parts.map((part, i) => {
    const from = copied[i];
    const pasted = from ? layOut(from, [take(span, to)], timing, newId) : [];
    return [
      ...layOut(part, rest, timing, newId),
      ...pasted.map((clip) => ({ ...clip, id: newId() })),
    ];
  });
  return moveToStart(parts, arranged);
}

/**
 * `to` is where it goes in the song as it is. What is between closes up. Inside
 * the span, nothing changes.
 */
export function moveTime(
  parts: readonly Part[],
  span: Span,
  to: number,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  const { start, end } = span;
  const length = end - start;
  const target = to > start && to < end ? start : to;
  const isEarlier = target <= start;
  const stretches = isEarlier
    ? [
        { start: 0, end: target, at: 0 },
        take(span, target),
        { start: target, end: start, at: target + length },
        { start: end, end: Infinity, at: end },
      ]
    : [
        { start: 0, end: start, at: 0 },
        { start: end, end: target, at: start },
        take(span, target - length),
        { start: target, end: Infinity, at: target },
      ];
  return arrangeParts(parts, stretches, timing, newId);
}

/** Softer or louder from now on, all of it if no span is given. */
export function changeSongGain(
  parts: readonly Part[],
  span: Span | null,
  changeDb: number,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  return parts.map((part) => {
    const { clips, recording } = part;
    const spans = getSongSpans(part, span, timing);
    return changeGain(clips, spans, changeDb, recording, newId);
  });
}

/** That of the loudest piece of any track there: what `changeSongGain` moves. */
export function getSongGain(
  parts: readonly Part[],
  span: Span | null,
  timing: Timing,
): number {
  const gains = parts.flatMap(
    (part) => getGain(part.clips, getSongSpans(part, span, timing)) ?? [],
  );
  return gains.length === 0 ? 0 : Math.max(...gains);
}

function getSongSpans(part: Part, span: Span | null, timing: Timing) {
  return span
    ? selectRange(part, span, timing).spans
    : getSpans([], 'all', part.clips, part.recording);
}

/** On top of what each note has there. */
export function changeSongEffect(
  parts: readonly Part[],
  span: Span,
  effectId: ClipEffectId,
  change: number,
  timing: Timing,
  newId?: NewId,
): ArrangedClips {
  return parts.map((part) => {
    const { clips, recording } = part;
    const { spans } = selectRange(part, span, timing);
    return changeEffect(clips, spans, effectId, change, recording, newId);
  });
}

/** The most that any track has there. */
export function getSongEffect(
  parts: readonly Part[],
  span: Span,
  effectId: ClipEffectId,
  timing: Timing,
): number {
  const affected = parts.filter(({ clips }) =>
    clips.some((clip) => clip[effectId]),
  );
  const amounts = affected.map((part) =>
    getEffect(part.clips, selectRange(part, span, timing).spans, effectId),
  );
  return Math.max(0, ...amounts);
}

function take(span: Span, at: number): Stretch {
  return { ...span, at, ringBeats: WHOLE_NOTE_BEATS };
}
