// What is heard of each recording, and when. The state is read here on its
// own, without the functions that made the arrangement: they would hide their
// own mistakes.

import { type ProjectState } from '../../src/features/project/projectPageReducer';
import { type Clip } from '../../src/features/tracks/clips';
import { type Ramp } from '../../src/features/tracks/curves';
import { NOTE_STARTS } from './sounds';

/** What is wrong with the song after a request. */
export type ArrangementCheck = (
  after: ProjectState,
  before: ProjectState,
) => string[];

/** From `from` to `to` of the recording, heard from `at` on, in seconds. */
export type Piece = { at: number; from: number; to: number };

/** A beat of the test projects. Every time may be off by one. */
export const BEAT_S = 0.5;
const TOLERANCE_S = BEAT_S + 0.05;
const STEP_S = 0.1;
/** Below this, nothing is heard. */
const SILENT = 0.02;
const FULL = 0.98;
/** Cuts and rounding move what is heard by no more than this. */
const SAME_TIME_S = 0.05;
const NO_EFFECTS = { crush: 0, tone: 0, echo: 0, space: 0 };

type Heard = {
  time: number;
  level: number;
  semitones: number;
  effects: Effects;
};

/** Of the part alone, from 0 to 100. */
type Effects = { crush: number; tone: number; echo: number; space: number };

export function all(...checks: ArrangementCheck[]): ArrangementCheck {
  return (after, before) => checks.flatMap((check) => check(after, before));
}

export function lasts(seconds: number): ArrangementCheck {
  return ({ tracks }) => {
    const ends = tracks.flatMap((track) => getClips(track).map(getEnd));
    const length = Math.max(...ends);
    return Math.abs(length - seconds) <= TOLERANCE_S
      ? []
      : [`the song lasts ${length.toFixed(1)} s, not ${seconds} s`];
  };
}

/** The tracks named play these pieces at full level, and all others as before. */
export function plays(expected: Record<string, Piece[]>): ArrangementCheck {
  return (after, before) =>
    after.tracks.flatMap((track) => {
      const { trackId } = track;
      const pieces = expected[trackId] ?? expected.all;
      const trackBefore = before.tracks.find((t) => t.trackId === trackId)!;
      if (!pieces) return checkUntouched(trackBefore, track);
      return checkPieces(trackId, getClips(track), pieces);
    });
}

type FadeCheck = {
  /** Without a name, all of them. */
  trackIds?: string[];
  kind: 'in' | 'out';
  /** Where it is silent. */
  silentAt: number;
  /** How long it may take. */
  shortest: number;
  longest: number;
};

/** The tracks keep theirs. */
export const hasNoFadeOfMix: ArrangementCheck = (after, before) => [
  ...(after.mixCurves?.volume?.length ? ['the mix still fades'] : []),
  ...after.tracks.flatMap((track) =>
    checkUntouched(
      before.tracks.find(({ trackId }) => trackId === track.trackId)!,
      track,
    ),
  ),
];

export function fades(fade: FadeCheck): ArrangementCheck {
  const { trackIds, kind, silentAt, shortest, longest } = fade;
  const direction = kind === 'in' ? 1 : -1;
  return (after, before) =>
    after.tracks.flatMap((track) => {
      const { trackId } = track;
      if (trackIds && !trackIds.includes(trackId)) {
        const trackBefore = before.tracks.find((t) => t.trackId === trackId)!;
        return checkUntouched(trackBefore, track);
      }
      const clips = getClips(track);
      const levelAfter = (seconds: number) => {
        const time = silentAt + direction * seconds;
        const ramps = [track.curves, after.mixCurves].flatMap((curves) => [
          ...(curves?.volume ?? []),
          ...(curves?.partVolume ?? []),
        ]);
        return (hear(clips, time)[0]?.level ?? 0) * getRampLevel(ramps, time);
      };
      const problems = [];
      if (levelAfter(SAME_TIME_S) > 0.1) problems.push('does not begin silent');
      if (levelAfter(shortest / 2) > FULL) problems.push('is too short');
      if (levelAfter(longest + TOLERANCE_S) < FULL)
        problems.push('is too long');
      return problems.map((problem) => `${trackId}: the fade ${problem}`);
    });
}

/** How a note is heard, or `null` if it is not. */
export type HeardNote =
  | ({
      /** How much later than before. */
      later: number;
      decibels: number;
      semitones: number;
      factor: number;
    } & Effects)
  | null;

/** Which notes of a track changed, and how. All others are as before. */
export function changesNotes(
  trackId: string,
  starts: readonly number[],
  expected: Record<number, (note: HeardNote) => boolean>,
): ArrangementCheck {
  return (after, before) => {
    const find = (state: ProjectState) =>
      getClips(state.tracks.find((track) => track.trackId === trackId)!);
    const [clipsBefore, clips] = [find(before), find(after)];
    const notes = starts.flatMap((start, i) => {
      const home = findNote(clipsBefore, start, start);
      const note = findNote(clips, start, start);
      const isRight = expected[i + 1];
      const isFine = isRight ? isRight(note) : isSameNote(note, home);
      return isFine ? [] : [describeNote(trackId, i + 1, note, home)];
    });
    const others = after.tracks
      .filter((track) => track.trackId !== trackId)
      .flatMap((track) =>
        checkUntouched(
          before.tracks.find((t) => t.trackId === track.trackId)!,
          track,
        ),
      );
    return [...notes, ...others];
  };
}

type PartCheck = {
  /** Without a name, all of them. */
  trackIds?: string[];
  /** In seconds of a song that was not rearranged. */
  from: number;
  to: number;
  isRight: (note: HeardNote) => boolean;
};

/** Which notes changed, by when they begin. All others are as before. */
export function changesPart(part: PartCheck): ArrangementCheck {
  const { trackIds, from, to, isRight } = part;
  const isAtEdge = (start: number) =>
    [from, to].some((edge) => Math.abs(edge - start) < TOLERANCE_S);
  return (after, before) =>
    after.tracks.flatMap((track) => {
      const { trackId } = track;
      const trackBefore = before.tracks.find((t) => t.trackId === trackId)!;
      if (trackIds && !trackIds.includes(trackId)) {
        return checkUntouched(trackBefore, track);
      }
      return NOTE_STARTS[trackId].flatMap((start, i) => {
        if (isAtEdge(start)) return [];
        const home = findNote(getClips(trackBefore), start, start);
        const note = findNote(getClips(track), start, start);
        const isInside = start > from && start < to;
        const isFine = isInside ? isRight(note) : isSameNote(note, home);
        return isFine ? [] : [describeNote(trackId, i + 1, note, home)];
      });
    });
}

function describeNote(
  trackId: string,
  number: number,
  note: HeardNote,
  before: HeardNote,
): string {
  const [now, then] = [note, before].map((heard) => JSON.stringify(heard));
  return `${trackId}: note ${number} is ${now}, before ${then}`;
}

function findNote(
  clips: readonly Clip[],
  start: number,
  homeTime: number,
): HeardNote {
  // Just after its attack, since it is cut a little before.
  const time = start + SAME_TIME_S;
  const clip = clips.find(
    ({ offset, length }) => offset <= time && time < offset + length,
  );
  if (!clip) return null;
  const { stretch = 1, gainDb = 0, semitones = 0 } = clip;
  const heardAt = clip.start + (start - clip.offset) * stretch;
  return {
    later: heardAt - homeTime,
    decibels: gainDb,
    semitones,
    factor: stretch,
    ...getEffects(clip),
  };
}

function isSameNote(a: HeardNote, b: HeardNote): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.later - b.later) < SAME_TIME_S &&
    Math.abs(a.decibels - b.decibels) < 0.01 &&
    a.semitones === b.semitones &&
    Math.abs(a.factor - b.factor) < 0.01 &&
    isSameEffects(a, b)
  );
}

function getEffects({ crush = 0, tone = 0, echo = 0, space = 0 }: Clip) {
  return { crush, tone, echo, space };
}

function isSameEffects(a: Effects, b: Effects): boolean {
  return (['crush', 'tone', 'echo', 'space'] as const).every(
    (name) => a[name] === b[name],
  );
}

type TestedTrack = ProjectState['tracks'][number];

function checkUntouched(before: TestedTrack, after: TestedTrack): string[] {
  const read = ({ clips, curves }: TestedTrack) =>
    JSON.stringify([clips, curves]);
  return read(before) === read(after)
    ? []
    : [`${after.trackId}: its clips or fades changed`];
}

function checkPieces(
  trackId: string,
  clips: readonly Clip[],
  pieces: readonly Piece[],
): string[] {
  const edges = pieces.flatMap(({ at, from, to }) => [at, at + to - from]);
  const end = Math.max(...edges, ...clips.map(getEnd));
  for (let time = STEP_S / 2; time < end; time += STEP_S) {
    if (edges.some((edge) => Math.abs(edge - time) <= TOLERANCE_S)) continue;
    const piece = pieces.find(
      ({ at, from, to }) => time >= at && time < at + to - from,
    );
    const wanted = piece ? piece.from + time - piece.at : null;
    const heard = hear(clips, time).filter(({ level }) => level > SILENT);
    const isRight =
      wanted === null
        ? heard.length === 0
        : heard.length === 1 &&
          Math.abs(heard[0].time - wanted) <= TOLERANCE_S &&
          heard[0].level > FULL &&
          heard[0].semitones === 0 &&
          isSameEffects(heard[0].effects, NO_EFFECTS);
    if (!isRight) {
      return [
        `${trackId}: at ${time.toFixed(1)} s of the song, ` +
          `${JSON.stringify(heard)} is heard, not ${wanted?.toFixed(1)}`,
      ];
    }
  }
  return [];
}

function getRampLevel(ramps: readonly Ramp[], time: number): number {
  const levels = ramps
    .filter(({ start, end }) => time >= start && time < end)
    .map(
      ({ start, end, from, to }) =>
        from + ((time - start) / (end - start)) * (to - from),
    );
  return Math.min(1, ...levels);
}

function hear(clips: readonly Clip[], time: number): Heard[] {
  return clips
    .filter((clip) => time >= clip.start && time < getEnd(clip))
    .map((clip) => {
      const { stretch = 1, gainDb = 0, semitones = 0 } = clip;
      const { fadeIn = 0, fadeOut = 0 } = clip;
      const since = time - clip.start;
      const left = getEnd(clip) - time;
      const level =
        10 ** (gainDb / 20) *
        (fadeIn > 0 ? Math.min(1, since / fadeIn) : 1) *
        (fadeOut > 0 ? Math.min(1, left / fadeOut) : 1);
      return {
        time: clip.offset + since / stretch,
        level,
        semitones,
        effects: getEffects(clip),
      };
    });
}

function getClips({ clips, startTime, duration = 0 }: TestedTrack): Clip[] {
  const whole = { id: '', start: startTime, offset: 0, length: duration };
  return clips ?? [whole];
}

function getEnd({ start, length, stretch = 1 }: Clip): number {
  return start + length * stretch;
}
