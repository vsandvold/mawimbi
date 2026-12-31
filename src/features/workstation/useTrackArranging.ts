import { useMemo } from 'react';
import { getTiming, type Part, type Span } from '../arrange/arrangeParts';
import {
  pasteSelection,
  type Selection,
  trimEnd,
  trimStart,
} from '../arrange/arrangeTrack';
import {
  type FadeKind,
  getClipsSpan,
  getFadeSeconds,
  getTrackFadeSpan,
  pasteCurves,
  setFade,
  trimCurves,
} from '../arrange/curves';
import { type TrackWidth } from '../arrange/noteSelection';
import {
  findBeatIndex,
  findNearestBeat,
  getBeatLength,
  getPeriod,
} from '../arrange/songBeats';
import { usePlaybackService } from '../playback/usePlaybackService';
import { type Clip, getClips } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { type CopiedPart } from './clipboard';

/** The beam rests a little before the end of what it is about. */
const NEAR_END_S = 0.05;

/** What is left out stays. `null` is as recorded, or without fades. */
export type TrackEdit = { clips?: Clip[] | null; curves?: Curves | null };

type TrackArrangingOptions = {
  part: Part;
  /** Its fades. */
  curves: Curves | null;
  selection: Selection;
  /** What is selected, as it is heard. */
  span: Span;
  width: TrackWidth;
  /** If the selection was counted in beats, how long they are. */
  counted: Span | null;
  beats: readonly number[];
  isOnBeat: boolean;
  /** Stores it. The selection is then `shift` later than it was. */
  onEdit: (edit: TrackEdit, shift: number, selection: Selection) => void;
  /** Where the beam is, or comes back to. */
  getRestingTime: () => number;
};

/** Pastes, trims and fades what is selected in a track. */
export function useTrackArranging({
  part,
  curves,
  selection,
  span,
  width,
  counted,
  beats,
  isOnBeat,
  onEdit,
  getRestingTime,
}: TrackArrangingOptions) {
  const playback = usePlaybackService();
  const timing = getTiming(getBeatLength(beats, span.start), isOnBeat);

  /** After how long it can come again, in time. */
  const getOwnPeriod = () => {
    const { start, end } = counted ?? span;
    const isExact = counted !== null || !isOnBeat;
    const stepBeats = width === 'note' ? 0.5 : 1;
    const length = isExact
      ? end - start
      : getPeriod(beats, start, end - start, stepBeats);
    return { start, length };
  };

  const paste = (copy: CopiedPart) => {
    const isAtEnd = width === 'all' && getRestingTime() > span.end - NEAR_END_S;
    const isPart = width === 'phrase' || width === 'section';
    const isSame = isCopyOf(selection, copy.selection);
    if (isPart || isAtEnd || isSame) pasteAfter(copy, isSame);
    else pasteAtBeam(copy);
  };

  /** Each further tap adds one more, because what was pasted is selected. */
  const pasteAfter = (copy: CopiedPart, isSame: boolean) => {
    const own = getOwnPeriod();
    const end = own.start + own.length;
    const { start, length } = copy.period;
    const shift = isSame ? end - start : getShift(start, end);
    const after = { selection, start: end, end: start + length + shift };
    const place = { shift, isAdded: false };
    const clips = pasteSelection(part, copy, { ...place, after }, timing);
    const copied = { start, end: start + length };
    const pasted = pasteCurves(curves, copy.curves, copied, place);
    onEdit({ clips, curves: pasted }, shift, copy.selection);
  };

  const pasteAtBeam = (copy: CopiedPart) => {
    const time = getRestingTime();
    const { start } = copy.span;
    const target = isOnBeat ? beats[findBeatIndex(beats, time)] : time;
    const shift = Math.max(getShift(start, target), -start);
    const place = { shift, isAdded: copy.width === 'note' };
    const clips = pasteSelection(part, copy, place, timing);
    const pasted = pasteCurves(curves, copy.curves, copy.span, place);
    onEdit({ clips, curves: pasted }, shift, copy.selection);
  };

  /** What begins at `from` keeps its place within the beat. */
  const getShift = (from: number, to: number) =>
    isOnBeat
      ? findNearestBeat(beats, to)! - findNearestBeat(beats, from)!
      : to - from;

  const setting = width === 'all' ? 'volume' : 'partVolume';
  const fadeSpan = useMemo(
    () => getTrackFadeSpan(part, span, timing),
    // New objects with each render, but the same times.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [part.clips, part.notes, span.start, span.end, timing.beat, timing.snap],
  );

  const getTimeHere = () => {
    const { transportTime: time } = playback;
    return isOnBeat ? findNearestBeat(beats, time)! : time;
  };

  const trim = (clips: Clip[] | null) => {
    const { duration, homeShift: startTime } = part.recording;
    const after = getClips({ startTime, duration, clips: clips ?? undefined });
    const isAny = part.clips.length > 0 && after.length > 0;
    const trimmed = isAny
      ? trimCurves(curves, getClipsSpan(part.clips), getClipsSpan(after))
      : curves;
    onEdit({ clips, curves: trimmed }, 0, selection);
  };

  return {
    copy: () => ({
      part,
      curves,
      selection,
      span,
      width,
      period: getOwnPeriod(),
    }),
    paste,
    /** How far a copy has to go to come right after it. */
    copyLength: getOwnPeriod().length,
    /** How long a fade of the selection can be. */
    fadeSeconds: fadeSpan.end - fadeSpan.start,
    getFade: (kind: FadeKind) =>
      getFadeSeconds(curves, setting, fadeSpan, kind),
    fade: (kind: FadeKind, seconds: number) =>
      setFade(curves, setting, fadeSpan, kind, seconds),
    startHere: () => trim(trimStart(part, getTimeHere(), timing)),
    endHere: () => trim(trimEnd(part, getTimeHere(), timing)),
  };
}

/** Whether they are the same notes of the recording, wherever they are. */
function isCopyOf({ notes: a }: Selection, { notes: b }: Selection): boolean {
  return (
    a.length > 0 &&
    a.length === b.length &&
    a.every((note, i) => note.event.start === b[i].event.start)
  );
}
