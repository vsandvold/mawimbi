// What `project.json` in a project file holds (spec 012, decision 7).
//
// A file that was saved once must open in every later version. So version 1
// may only grow by fields that can be missing. Anything else needs a new
// version, and code that still reads this one.
//
// Version 2 has clips (spec 013, decision 8). A Mawimbi from before them would
// play the whole recording without noticing, so it must not open such a file.
// A project without clips is still written as version 1.
//
// Version 3 has clips at another pitch or length (spec 013, N5). A Mawimbi that
// knows only version 2 would leave both out. The same rule holds.
//
// Version 4 has effects on the whole mix or on clips (spec 014, decision 6). An
// older Mawimbi would leave out the first, and call the second damaged. So does
// one from the day on which version 4 did not have all of them yet.

import { INSTRUMENT_LABELS } from '../classification/instrumentLabels';
import {
  DEFAULT_EFFECT_AMOUNTS,
  EFFECT_ORDER,
  type EffectAmounts,
} from '../tracks/EffectsChain';
import { type Clip, hasEffect, isRendered } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import { ECHO_SUBDIVISIONS } from '../tracks/echoSync';
import { type Track } from '../tracks/types';
import { checkClips } from './checkClips';
import {
  checkAmount,
  checkBoolean,
  checkBoundaries,
  checkOneOf,
  checkSemitones,
  checkTitle,
  checkUnit,
  isObject,
} from './checkEdit';
import { checkMixCurves, checkTrackCurves } from './checkCurves';
import { COLOR_PALETTE, type ProjectState } from './projectPageReducer';

const FORMAT = 'mawimbi-project';
const VERSION_WITHOUT_CLIPS = 1;
const VERSION_WITHOUT_NOTE_SOUNDS = 2;
const VERSION_WITHOUT_WIDER_EFFECTS = 3;
const VERSION_WITHOUT_CURVES = 4;
const VERSION = 5;
const MAX_COLOR = 255;

/** The ids are left out, because opening gives new ones. */
export type FileTrack = Omit<Track, 'trackId'> & {
  /** Where in the file its sound is. */
  audio: string;
  /** Where in the file is what was found out about it, without the ending. */
  analysis?: string;
};

export type FileProject = Omit<ProjectState, 'id' | 'tracks'> & {
  tracks: FileTrack[];
};

/** Why a file cannot be opened, in words for the user. */
export class ProjectFileError extends Error {}

export function formatContent(project: FileProject): string {
  const content = { format: FORMAT, version: getVersion(project), ...project };
  return JSON.stringify(content, null, 2);
}

/** The oldest that plays it right. */
function getVersion(project: FileProject): number {
  const { tracks, mixEffects, mixCurves } = project;
  if (mixCurves || tracks.some((track) => track.curves)) return VERSION;
  const clips = tracks.flatMap((track) => track.clips ?? []);
  if (mixEffects || clips.some(hasEffect)) return VERSION_WITHOUT_CURVES;
  if (clips.some(isRendered)) return VERSION_WITHOUT_WIDER_EFFECTS;
  return tracks.some((track) => track.clips !== undefined)
    ? VERSION_WITHOUT_NOTE_SOUNDS
    : VERSION_WITHOUT_CLIPS;
}

/** Takes nothing about `text` for granted, and leaves out what it does not know. */
export function parseContent(text: string): FileProject {
  const content = parseJson(text);
  if (!isObject(content) || content.format !== FORMAT) {
    throw new ProjectFileError('This is not a Mawimbi project file.');
  }
  const { version, title, nextColorId, nextIndex, tracks } = content;
  const { mixEffects, mixCurves } = content;
  refuse(version === 0 ? 'version is wrong' : checkCount('version', version));
  if ((version as number) > VERSION) {
    throw new ProjectFileError(
      'This file was made with a newer version of Mawimbi.',
    );
  }
  refuse(
    checkTitle(title) ??
      checkCount('nextColorId', nextColorId) ??
      checkCount('nextIndex', nextIndex) ??
      ifGiven(mixEffects, checkEffects) ??
      ifGiven(mixCurves, checkMixCurves),
  );
  if (!Array.isArray(tracks)) throw damaged('tracks must be a list');
  return withoutUndefined({
    title: title as string,
    // The palette may be shorter one day.
    nextColorId: (nextColorId as number) % COLOR_PALETTE.length,
    nextIndex: nextIndex as number,
    tracks: tracks.map(parseTrack),
    mixEffects:
      mixEffects === undefined
        ? undefined
        : pickEffects(mixEffects as EffectAmounts),
    // Refused above if they held anything unknown.
    mixCurves: mixCurves as Curves | undefined,
  });
}

function parseTrack(track: unknown): FileTrack {
  if (!isObject(track)) throw damaged('a track must be an object');
  const { volume, mute, solo, pitchSemitones, instrument, echoSync } = track;
  const { duration, clips } = track;
  refuse(
    checkText('audio', track.audio) ??
      checkText('fileName', track.fileName) ??
      checkCount('index', track.index) ??
      checkPositive('startTime', track.startTime) ??
      ifGiven(duration, (value) => checkPositive('duration', value)) ??
      ifGiven(clips, (value) => checkClips(value, duration)) ??
      checkColor(track.color) ??
      ifGiven(volume, (value) => checkAmount('volume', value)) ??
      ifGiven(mute, (value) => checkBoolean('mute', value)) ??
      ifGiven(solo, (value) => checkBoolean('solo', value)) ??
      ifGiven(pitchSemitones, checkSemitones) ??
      ifGiven(track.unit, checkUnit) ??
      ifGiven(track.boundaries, checkBoundaries) ??
      ifGiven(instrument, (value) =>
        checkOneOf('instrument', value, INSTRUMENT_LABELS),
      ) ??
      ifGiven(echoSync, (value) =>
        checkOneOf('echoSync', value, ECHO_SUBDIVISIONS),
      ) ??
      ifGiven(track.analysis, (value) => checkText('analysis', value)) ??
      ifGiven(track.tempo, checkTempo) ??
      ifGiven(track.effects, checkEffects) ??
      ifGiven(track.curves, checkTrackCurves),
  );
  const known = track as FileTrack;
  const { color, tempo, effects, boundaries } = known;
  return withoutUndefined({
    audio: known.audio,
    analysis: known.analysis,
    fileName: known.fileName,
    index: known.index,
    startTime: known.startTime,
    duration: known.duration,
    clips: known.clips?.map(pickClip),
    color: { r: color.r, g: color.g, b: color.b },
    volume: known.volume,
    mute: known.mute,
    solo: known.solo,
    pitchSemitones: known.pitchSemitones,
    unit: known.unit,
    boundaries: boundaries && {
      split: boundaries.split,
      joined: boundaries.joined,
    },
    instrument: known.instrument,
    echoSync: known.echoSync,
    tempo: tempo && { bpm: tempo.bpm, confidence: tempo.confidence },
    effects: effects && pickEffects(effects),
    curves: known.curves,
  });
}

function pickClip(clip: Clip): Clip {
  const { id, start, offset, length, ...rest } = clip;
  const { fadeIn, fadeOut, gainDb, semitones, stretch } = rest;
  const { crush, tone, echo, space } = rest;
  return withoutUndefined({
    id,
    start,
    offset,
    length,
    fadeIn,
    fadeOut,
    gainDb,
    semitones,
    stretch,
    crush,
    tone,
    echo,
    space,
  });
}

/** An effect that did not exist yet when the file was saved is off. */
function pickEffects(effects: EffectAmounts): EffectAmounts {
  const picked = { ...DEFAULT_EFFECT_AMOUNTS };
  for (const effectId of EFFECT_ORDER) {
    picked[effectId] = effects[effectId] ?? picked[effectId];
  }
  return picked;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw damaged('project.json cannot be read');
  }
}

function refuse(reason: string | null): void {
  if (reason !== null) throw damaged(reason);
}

function damaged(reason: string): ProjectFileError {
  return new ProjectFileError(`This file is damaged: ${reason}.`);
}

function ifGiven(
  value: unknown,
  check: (value: unknown) => string | null,
): string | null {
  return value === undefined ? null : check(value);
}

function checkText(name: string, value: unknown): string | null {
  return typeof value === 'string' ? null : `${name} must be a text`;
}

function checkCount(name: string, value: unknown): string | null {
  return Number.isSafeInteger(value) && (value as number) >= 0
    ? null
    : `${name} must be a whole number from 0`;
}

function checkPositive(name: string, value: unknown): string | null {
  return Number.isFinite(value) && (value as number) >= 0
    ? null
    : `${name} must be a number from 0`;
}

function checkColor(color: unknown): string | null {
  const isColor =
    isObject(color) &&
    [color.r, color.g, color.b].every(
      (part) => checkCount('color', part) === null && Number(part) <= MAX_COLOR,
    );
  return isColor ? null : `color must be r, g and b from 0 to ${MAX_COLOR}`;
}

function checkTempo(tempo: unknown): string | null {
  if (!isObject(tempo)) return 'tempo must be an object';
  return (
    checkPositive('bpm', tempo.bpm) ??
    checkPositive('confidence', tempo.confidence)
  );
}

function checkEffects(effects: unknown): string | null {
  if (!isObject(effects)) return 'effects must be an object';
  for (const effectId of EFFECT_ORDER) {
    const reason = ifGiven(effects[effectId], (amount) =>
      checkAmount(effectId, amount),
    );
    if (reason !== null) return reason;
  }
  return null;
}

/** In a stored project, what is not set is not there either. */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as T;
}
