// What is heard of each recording, and when. The state is read here on its
// own, without the functions that made the arrangement: they would hide their
// own mistakes.

import { type ProjectState } from '../../src/features/project/projectPageReducer';
import { type Clip } from '../../src/features/tracks/clips';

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

type Heard = { time: number; level: number; semitones: number };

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
      const levelAfter = (seconds: number) =>
        hear(clips, silentAt + direction * seconds)[0]?.level ?? 0;
      const problems = [];
      if (levelAfter(SAME_TIME_S) > 0.1) problems.push('does not begin silent');
      if (levelAfter(shortest / 2) > FULL) problems.push('is too short');
      if (levelAfter(longest + TOLERANCE_S) < FULL)
        problems.push('is too long');
      return problems.map((problem) => `${trackId}: the fade ${problem}`);
    });
}

/** How a note is heard, or `null` if it is not. */
export type HeardNote = {
  /** How much later than before. */
  later: number;
  decibels: number;
  semitones: number;
  factor: number;
} | null;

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
      return isFine
        ? []
        : [
            `note ${i + 1} is ${JSON.stringify(note)}, before ${JSON.stringify(home)}`,
          ];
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
  };
}

function isSameNote(a: HeardNote, b: HeardNote): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.later - b.later) < SAME_TIME_S &&
    Math.abs(a.decibels - b.decibels) < 0.01 &&
    a.semitones === b.semitones &&
    Math.abs(a.factor - b.factor) < 0.01
  );
}

type TestedTrack = ProjectState['tracks'][number];

function checkUntouched(before: TestedTrack, after: TestedTrack): string[] {
  return JSON.stringify(before.clips) === JSON.stringify(after.clips)
    ? []
    : [`${after.trackId}: its clips changed`];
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
          heard[0].semitones === 0;
    if (!isRight) {
      return [
        `${trackId}: at ${time.toFixed(1)} s of the song, ` +
          `${JSON.stringify(heard)} is heard, not ${wanted?.toFixed(1)}`,
      ];
    }
  }
  return [];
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
      return { time: clip.offset + since / stretch, level, semitones };
    });
}

function getClips({ clips, startTime, duration = 0 }: TestedTrack): Clip[] {
  const whole = { id: '', start: startTime, offset: 0, length: duration };
  return clips ?? [whole];
}

function getEnd({ start, length, stretch = 1 }: Clip): number {
  return start + length * stretch;
}
