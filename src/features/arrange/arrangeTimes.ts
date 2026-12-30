// Lays out what is known about a recording by the clips of its track (spec
// 013, decision 5). Times go in as seconds of the recording and come out as
// seconds of the song, so nothing has to be analysed again after an edit.

import {
  type Clip,
  getClipEnd,
  getPlacement,
  toSongTime,
} from '../tracks/clips';
import { type TranscriptionSegment } from '../transcription/types';
import { createOverlapFinder } from '../../shared/findOverlaps';

/** Pieces that are this close run on. Far less than anyone can hear. */
const JOIN_TOLERANCE_S = 0.001;
/** Closer than two events can be. It is one, played twice at a time. */
const SAME_EVENT_S = 0.05;

type Stretch = Pick<
  Clip,
  'start' | 'offset' | 'length' | 'semitones' | 'stretch'
>;
type Span = { start: number; end: number };
type Note = {
  startTime: number;
  endTime: number;
  midiNote: number;
  pitchBends?: number[];
};

/** For what has no length, such as beats. */
export function arrangeTimes(
  times: readonly number[],
  clips: readonly Clip[],
): number[] {
  const findTimes = createOverlapFinder(times, (time) => ({
    start: time,
    end: time,
  }));
  return clips
    .flatMap((clip) => {
      const { offset, length } = clip;
      const placement = getPlacement(clip);
      return findTimes({ start: offset, end: offset + length })
        .filter((time) => time >= offset && time < offset + length)
        .map((time) => toSongTime(placement, time));
    })
    .sort((a, b) => a - b)
    .filter((time, i, all) => i === 0 || time - all[i - 1] >= SAME_EVENT_S);
}

export function arrangeNotes<T extends Note>(
  notes: readonly T[],
  clips: readonly Clip[],
): T[] {
  const findNotes = createOverlapFinder(notes, (note) => ({
    start: note.startTime,
    end: note.endTime,
  }));
  return joinClips(clips).flatMap((stretch) =>
    findNotes(getRecorded(stretch)).flatMap((note) => {
      const span = { start: note.startTime, end: note.endTime };
      const heard = cutTo(stretch, span);
      if (heard.end <= heard.start) return [];
      const placed = toSong(stretch, heard);
      const part: T = {
        ...note,
        startTime: placed.start,
        endTime: placed.end,
        midiNote: note.midiNote + (stretch.semitones ?? 0),
      };
      if (note.pitchBends) {
        part.pitchBends = cutBends(note.pitchBends, span, heard);
      }
      return [part];
    }),
  );
}

/**
 * The lines in the order in which they are heard. What is sung twice is there
 * twice. A word is where its middle is heard, so that a cut through it neither
 * doubles nor loses it. The transcription can put the last ones beyond the end
 * of the recording, so that has to be known.
 */
export function arrangeLyrics(
  segments: readonly TranscriptionSegment[],
  clips: readonly Clip[],
  duration = Infinity,
): TranscriptionSegment[] {
  const getMiddle = ({ start, end }: Span) =>
    Math.min((start + end) / 2, duration);
  const findSegments = createOverlapFinder(segments, (segment) => {
    const middles = getItems(segment).map(getMiddle);
    return { start: Math.min(...middles), end: Math.max(...middles) };
  });
  const placed = joinClips(clips).flatMap((stretch) =>
    findSegments(getRecorded(stretch)).flatMap((segment) => {
      return getItems(segment).flatMap((item, index) => {
        const middle = getMiddle(item);
        if (!isPlayedIn(stretch, middle, duration)) return [];
        const placed = toSong(stretch, cutTo(stretch, item));
        return [{ segment, index, ...placed }];
      });
    }),
  );
  return splitIntoLines(placed).map((line) => {
    const [{ segment, start }] = line;
    const { end } = line[line.length - 1];
    if (segment.words.length === 0) return { ...segment, start, end };
    const words = line.map((word) => ({
      ...segment.words[word.index],
      start: word.start,
      end: word.end,
    }));
    return { text: words.map(({ text }) => text).join(' '), start, end, words };
  });
}

/**
 * The clip that fills most of the time between `from` and `to` of the song, or
 * null in a pause. Runs per frame, so it makes no new objects.
 */
export function findMostHeard(
  clips: readonly Clip[],
  from: number,
  to: number,
): Clip | null {
  let best: Clip | null = null;
  let longest = 0;
  for (const clip of clips) {
    if (clip.start >= to) break;
    const end = Math.min(to, getClipEnd(clip));
    const heard = end - Math.max(from, clip.start);
    if (heard > longest) {
      best = clip;
      longest = heard;
    }
  }
  return best;
}

/** Without word times, a line is placed as a whole. */
function getItems(segment: TranscriptionSegment): readonly Span[] {
  return segment.words.length > 0 ? segment.words : [segment];
}

/** As one, where the recording runs on, whatever the volume does there. */
function joinClips(clips: readonly Clip[]): Stretch[] {
  const joined: Stretch[] = [];
  // Clips are in the order of the song, so what has ended does not go on.
  let open: Stretch[] = [];
  for (const { start, offset, length, semitones = 0, stretch = 1 } of clips) {
    open = open.filter((other) => getClipEnd(other) > start - JOIN_TOLERANCE_S);
    const before = open.find(
      (other) =>
        other.semitones === semitones &&
        other.stretch === stretch &&
        Math.abs(getClipEnd(other) - start) < JOIN_TOLERANCE_S &&
        Math.abs(other.offset + other.length - offset) < JOIN_TOLERANCE_S,
    );
    if (before) {
      before.length = offset + length - before.offset;
    } else {
      const next = { start, offset, length, semitones, stretch };
      joined.push(next);
      open.push(next);
    }
  }
  return joined;
}

/** A little more than what a clip has of the recording. */
function getRecorded({ offset, length }: Stretch): Span {
  return {
    start: offset - JOIN_TOLERANCE_S,
    end: offset + length + JOIN_TOLERANCE_S,
  };
}

function isPlayedIn(
  { offset, length }: Stretch,
  time: number,
  duration: number,
): boolean {
  const end = offset + length;
  const isLast = end >= duration - JOIN_TOLERANCE_S;
  return time >= offset && (time < end || isLast);
}

function cutTo({ offset, length }: Stretch, { start, end }: Span): Span {
  const clamp = (time: number) =>
    Math.min(Math.max(time, offset), offset + length);
  return { start: clamp(start), end: clamp(end) };
}

function toSong(stretch: Stretch, { start, end }: Span): Span {
  const placement = getPlacement(stretch);
  return {
    start: toSongTime(placement, start),
    end: toSongTime(placement, end),
  };
}

/** Bends are evenly spaced over their note. */
function cutBends(bends: number[], note: Span, heard: Span): number[] {
  const perSecond = bends.length / (note.end - note.start);
  const toIndex = (time: number) => Math.round((time - note.start) * perSecond);
  return bends.slice(toIndex(heard.start), toIndex(heard.end));
}

type PlacedWord = Span & { segment: TranscriptionSegment; index: number };

/** A line goes on as long as its words come one after the other. */
function splitIntoLines(words: PlacedWord[]): PlacedWord[][] {
  const lines: PlacedWord[][] = [];
  for (const word of words.sort((a, b) => a.start - b.start)) {
    const line = lines[lines.length - 1];
    const before = line?.[line.length - 1];
    const goesOn =
      before?.segment === word.segment && word.index > before.index;
    if (goesOn) line.push(word);
    else lines.push([word]);
  }
  return lines;
}
