// The arrangement and the notes as the agent sees them (spec 013, decision 7).
// Notes have the numbers that the screen shows, and beats are counted from 1.

import { type Part } from '../arrange/arrangeParts';
import { countPhrases } from '../arrange/noteSelection';
import {
  getNoteEnd,
  getNoteStart,
  type PlacedNote,
} from '../arrange/placedNotes';
import { getBeatLength, getBeatPosition } from '../arrange/songBeats';
import { getPitchName } from '../notes/pitchName';
import {
  type Clip,
  CLIP_EFFECTS,
  getClipEnd,
  hasEffect,
} from '../tracks/clips';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type Curves } from '../tracks/curves';
import { type Track, type TrackId } from '../tracks/types';
import { WHOLE_SONG } from './arrangingEdits';
import type SongDraft from './SongDraft';
import { type SongKnowledge } from './SongKnowledge';
import type TrackNames from './TrackNames';

export const UNKNOWN = 'not known yet';

/** Enough for a long solo. Each costs about ten tokens. */
const MAX_NOTES = 200;
/** What is cut into more pieces than this is not told piece by piece. */
const MAX_LISTED = 40;
/** Shorter rests are those between notes. */
const SAME_STRETCH_S = 0.1;
/** Less is no move that anybody made. */
const MOVED_S = 0.005;

export function describeSong(draft: SongDraft) {
  const { beats, end } = draft;
  const isBeatKnown = beats.length > 1;
  return {
    lengthSeconds: round(end),
    beats: isBeatKnown ? beats.length - 1 : UNKNOWN,
    ...(isBeatKnown && { beatSeconds: round(getBeatLength(beats, 0)) }),
    ...describeFades(draft.mixCurves),
  };
}

export function describePosition({ beats }: SongDraft, time: number) {
  return {
    second: round(time),
    ...(beats.length > 1 && { beat: toBeat(beats, time) }),
  };
}

export function describeSelection(draft: SongDraft, trackNames: TrackNames) {
  const selection = draft.getSelection();
  if (!selection) return null;
  const { kind, span } = selection;
  const from = describePosition(draft, span.start);
  const to = describePosition(draft, span.end);
  if (kind === 'song') return { track: WHOLE_SONG, from, to };
  const track = trackNames.getName(selection.trackId);
  if (kind === 'track') return { track, everything: true };
  const { notes } = draft.getPart(selection.trackId);
  const numbers = selection.notes.map((note) => notes.indexOf(note) + 1);
  return { track, notes: toRanges(numbers).join(), from, to };
}

/** Where a track plays, and what was done to its notes. */
export function describeArrangement(draft: SongDraft, trackId: TrackId) {
  const part = draft.getPart(trackId);
  const changed = describeChangedNotes(part.notes);
  const partEffects = describePartEffects(part);
  return {
    playsSeconds: limit(describeStretches(part)),
    ...describeFades(draft.getTrack(trackId).curves),
    ...(changed.length > 0 && { changedNotes: limit(changed) }),
    ...(partEffects.length > 0 && { partEffects: limit(partEffects) }),
  };
}

function describeFades(curves: Curves | null | undefined) {
  const { volume = [], partVolume = [] } = curves ?? {};
  const fades = [...volume, ...partVolume].map(({ start, end, from, to }) => ({
    direction: from < to ? 'in' : 'out',
    seconds: [start, end].map(round),
  }));
  return fades.length > 0 ? { fades: limit(fades) } : {};
}

export function describeNoteCount(draft: SongDraft, trackId: TrackId) {
  if (!draft.areNotesKnown(trackId)) return { noteCount: UNKNOWN };
  const { notes } = draft.getPart(trackId);
  return {
    unit: draft.getUnit(trackId),
    noteCount: notes.length,
    phraseCount: countPhrases(notes),
  };
}

/**
 * One after the other: number, phrase, second, seconds long, pitches. As JSON, they
 * would take twice as many tokens.
 */
type DescribedNotes = string;

/**
 * The notes of the selection and of the track in focus, for each track that
 * has any of them. Those of the selection come first, if there are too many.
 */
export function describeNotes(
  draft: SongDraft,
  knowledge: SongKnowledge,
): Map<TrackId, DescribedNotes> {
  const described = new Map<TrackId, DescribedNotes>();
  const selection = draft.getSelection();
  let left = MAX_NOTES;
  const add = (trackId: TrackId, wanted: readonly PlacedNote[]) => {
    const { notes } = draft.getPart(trackId);
    if (wanted.length === 0) return;
    left -= wanted.length;
    const track = draft.getTrack(trackId);
    described.set(
      trackId,
      wanted
        .map((note) => describeNote(note, notes.indexOf(note) + 1, track))
        .join('; '),
    );
  };

  const focused = knowledge.getTrackInFocus();
  const isThere = draft.tracks.some(({ trackId }) => trackId === focused);
  const selected = selection?.kind === 'notes' ? selection : null;
  if (selected && selected.trackId !== focused) {
    add(selected.trackId, selected.notes.slice(0, left));
  }
  if (focused !== null && isThere && left > 0) {
    const { notes } = draft.getPart(focused);
    const time = selection?.span.start ?? knowledge.getPlayhead();
    add(focused, takeAround(notes, time, left));
  }
  return described;
}

/** So many of them that follow each other, as evenly around it as they can. */
function takeAround(
  notes: readonly PlacedNote[],
  time: number,
  count: number,
): readonly PlacedNote[] {
  const next = notes.findIndex((note) => getNoteStart(note) >= time);
  const middle = next === -1 ? notes.length : next;
  const latest = Math.max(0, notes.length - count);
  const first = Math.min(latest, Math.max(0, middle - (count >> 1)));
  return notes.slice(first, first + count);
}

function describeNote(
  note: PlacedNote,
  number: number,
  { pitchSemitones = ORIGINAL_PITCH }: Track,
): string {
  const start = getNoteStart(note);
  const pitches = note.event.pitches.map((midi) =>
    nameNote(midi + note.semitones + pitchSemitones),
  );
  return [
    number,
    note.phrase + 1,
    round(start),
    round(getNoteEnd(note) - start),
    ...pitches,
  ].join(' ');
}

const SEMITONES = 12;

/** With its octave, where C4 is the middle C. */
function nameNote(midi: number): string {
  return `${getPitchName(midi)}${Math.floor(midi / SEMITONES) - 1}`;
}

function describeStretches({ clips }: Part): number[][] {
  const stretches: number[][] = [];
  for (const clip of clips) {
    const last = stretches.at(-1);
    const end = getClipEnd(clip);
    if (last && clip.start - last[1] < SAME_STRETCH_S) {
      last[1] = Math.max(last[1], end);
    } else {
      stretches.push([clip.start, end]);
    }
  }
  return stretches.map((times) => times.map(round));
}

/** By time, because there can be sound without notes, or with unknown ones. */
function describePartEffects({ clips, notes }: Part) {
  const parts: { start: number; end: number; effects: string }[] = [];
  for (const clip of clips.filter(hasEffect)) {
    const effects = JSON.stringify(getEffects(clip));
    const last = parts.at(-1);
    const runsOn =
      last?.effects === effects && clip.start - last.end < SAME_STRETCH_S;
    if (runsOn) last.end = Math.max(last.end, getClipEnd(clip));
    else parts.push({ start: clip.start, end: getClipEnd(clip), effects });
  }
  return parts.map(({ start, end, effects }) => {
    const numbers = notes.flatMap((note, i) => {
      const time = getNoteStart(note);
      return !note.isRemoved && time >= start && time < end ? [i + 1] : [];
    });
    return {
      seconds: [start, end].map(round),
      ...(numbers.length > 0 && { notes: toRanges(numbers).join() }),
      ...JSON.parse(effects),
    };
  });
}

function getEffects(clip: Clip) {
  return Object.fromEntries(
    CLIP_EFFECTS.filter((id) => clip[id]).map((id) => [id, clip[id]]),
  );
}

function describeChangedNotes(notes: readonly PlacedNote[]) {
  const byChange = new Map<string, number[]>();
  notes.forEach((note, i) => {
    const change = JSON.stringify(describeNoteChange(notes, note));
    byChange.set(change, [...(byChange.get(change) ?? []), i + 1]);
  });
  byChange.delete('{}');
  return [...byChange].map(([change, numbers]) => ({
    notes: toRanges(numbers).join(),
    ...JSON.parse(change),
  }));
}

function describeNoteChange(notes: readonly PlacedNote[], note: PlacedNote) {
  if (note.isRemoved) return { removed: true };
  const { gainDb, semitones, stretch } = note;
  const moved = getMove(notes, note);
  return {
    ...(gainDb !== 0 && { decibels: round(gainDb) }),
    ...(semitones !== 0 && { semitones }),
    ...(stretch !== 1 && { lengthFactor: round(stretch) }),
    ...(moved !== 0 && { secondsLater: round(moved) }),
  };
}

/** By itself, and not along with those around it. */
function getMove(notes: readonly PlacedNote[], note: PlacedNote): number {
  const index = notes.indexOf(note);
  const around = [notes[index - 1], notes[index + 1]].filter(
    (other) => other && !other.isRemoved,
  );
  const moves = around.map((other) => getShift(note) - getShift(other));
  const isAlone = moves.every(
    (move) => Math.abs(move) > MOVED_S && Math.abs(move - moves[0]) < MOVED_S,
  );
  return moves.length > 0 && isAlone && around.length === 2 ? moves[0] : 0;
}

function getShift(note: PlacedNote): number {
  return getNoteStart(note) - note.event.start;
}

/** `[1, 2, 3, 5]` as `1-3` and `5`. */
function toRanges(numbers: readonly number[]): string[] {
  const ranges: [number, number][] = [];
  for (const number of numbers) {
    const last = ranges.at(-1);
    if (last && last[1] === number - 1) last[1] = number;
    else ranges.push([number, number]);
  }
  return ranges.map(([from, to]) =>
    from === to ? `${from}` : `${from}-${to}`,
  );
}

function limit<T>(list: T[]): (T | string)[] {
  if (list.length <= MAX_LISTED) return list;
  const rest = list.length - MAX_LISTED;
  return [...list.slice(0, MAX_LISTED), `and ${rest} more`];
}

function toBeat(beats: readonly number[], time: number): number {
  return round(getBeatPosition(beats, time) + 1);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
