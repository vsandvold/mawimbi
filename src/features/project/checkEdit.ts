import { type Boundaries } from '../tracks/boundaries';
import { EVENT_UNITS } from '../tracks/eventUnit';
import { INSTRUMENT_LABELS } from '../classification/instrumentLabels';
import { selectConfidentTempo } from '../rhythm/tempo';
import { checkClips } from './checkClips';
import { checkMixCurves, checkTrackCurves } from './checkCurves';
import { EFFECT_ORDER } from '../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS } from '../tracks/echoSync';
import { MAX_SEMITONES, MIN_SEMITONES } from '../tracks/pitch';
import {
  CHOOSE_INSTRUMENT,
  DELETE_TRACK,
  MOVE_TRACK,
  RENAME_PROJECT,
  SET_MIX_CURVES,
  SET_MIX_EFFECT,
  SET_TRACK_CURVES,
  SET_TRACK_CLIPS,
  SET_TRACK_BOUNDARIES,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_ORDER,
  SET_TRACK_PITCH,
  SET_TRACK_UNIT,
  SET_TRACK_VOLUME,
  type EditCommand,
  type ProjectState,
} from './projectPageReducer';

const MIN_AMOUNT = 0;
const MAX_AMOUNT = 100;
const MAX_TITLE_LENGTH = 100;
/** Of each kind, for one track. More than anybody corrects by hand. */
const MAX_CORRECTIONS = 2000;

/**
 * Why `command` cannot be applied to `state`, or `null` if it can. Values are
 * refused rather than corrected, so that whoever sent them learns what was
 * wrong. The types promise more than a caller outside the app can: commands
 * may come from a language model, so nothing about them is taken for granted.
 */
export function checkEdit(
  state: ProjectState,
  command: EditCommand,
): string | null {
  if (!Array.isArray(command) || !isObject(command[1])) {
    return 'A command is a pair of a name and an object';
  }
  switch (command[0]) {
    case SET_TRACK_VOLUME:
      return (
        checkTrack(state, command[1].trackId) ??
        checkAmount('volume', command[1].volume)
      );
    case SET_TRACK_EFFECT:
      return (
        checkTrack(state, command[1].trackId) ??
        checkOneOf('effectId', command[1].effectId, EFFECT_ORDER) ??
        checkAmount('amount', command[1].amount)
      );
    case SET_MIX_EFFECT:
      return (
        checkOneOf('effectId', command[1].effectId, EFFECT_ORDER) ??
        checkAmount('amount', command[1].amount)
      );
    case SET_TRACK_PITCH:
      return (
        checkTrack(state, command[1].trackId) ??
        checkSemitones(command[1].semitones)
      );
    case SET_TRACK_ECHO_SYNC:
      return (
        checkTrack(state, command[1].trackId) ??
        checkEchoSync(state, command[1])
      );
    case SET_TRACK_CLIPS:
      return (
        checkTrack(state, command[1].trackId) ??
        checkTrackClips(state, command[1])
      );
    case SET_TRACK_CURVES:
      return (
        checkTrack(state, command[1].trackId) ??
        (command[1].curves === null
          ? null
          : checkTrackCurves(command[1].curves))
      );
    case SET_MIX_CURVES:
      return command[1].curves === null
        ? null
        : checkMixCurves(command[1].curves);
    case SET_TRACK_MUTE_SOLO:
      return (
        checkTrack(state, command[1].trackId) ??
        checkBoolean('mute', command[1].mute) ??
        checkBoolean('solo', command[1].solo)
      );
    case SET_TRACK_UNIT:
      return (
        checkTrack(state, command[1].trackId) ??
        (command[1].unit === null ? null : checkUnit(command[1].unit))
      );
    case SET_TRACK_BOUNDARIES:
      return (
        checkTrack(state, command[1].trackId) ??
        checkBoundaries(command[1].boundaries)
      );
    case CHOOSE_INSTRUMENT:
      return (
        checkTrack(state, command[1].trackId) ??
        (command[1].instrument === null
          ? null
          : checkOneOf('instrument', command[1].instrument, INSTRUMENT_LABELS))
      );
    case DELETE_TRACK:
      return checkTrack(state, command[1].trackId);
    case MOVE_TRACK:
      return (
        checkPosition(state, 'fromIndex', command[1].fromIndex) ??
        checkPosition(state, 'toIndex', command[1].toIndex)
      );
    case SET_TRACK_ORDER:
      return checkOrder(state, command[1].trackIds);
    case RENAME_PROJECT:
      return checkTitle(command[1].title);
    default:
      return `Unknown command: ${String(command[0])}`;
  }
}

function checkTrack(state: ProjectState, trackId: unknown): string | null {
  return state.tracks.some((track) => track.trackId === trackId)
    ? null
    : `There is no track ${String(trackId)}`;
}

export function checkAmount(name: string, value: unknown): string | null {
  const isInRange =
    Number.isFinite(value) &&
    (value as number) >= MIN_AMOUNT &&
    (value as number) <= MAX_AMOUNT;
  return isInRange
    ? null
    : `${name} must be a number from ${MIN_AMOUNT} to ${MAX_AMOUNT}`;
}

export function checkSemitones(value: unknown): string | null {
  const isInRange =
    Number.isInteger(value) &&
    (value as number) >= MIN_SEMITONES &&
    (value as number) <= MAX_SEMITONES;
  return isInRange
    ? null
    : `semitones must be a whole number from ${MIN_SEMITONES} to ${MAX_SEMITONES}`;
}

export function checkOneOf(
  name: string,
  value: unknown,
  allowed: readonly string[],
): string | null {
  return allowed.includes(value as string)
    ? null
    : `${name} must be one of: ${allowed.join(', ')}`;
}

export function checkUnit(value: unknown): string | null {
  return checkOneOf('unit', value, EVENT_UNITS);
}

export function checkBoundaries(value: unknown): string | null {
  if (!isObject(value)) return 'boundaries must be an object';
  const { split, joined } = value as Partial<Boundaries>;
  return checkTimes('split', split) ?? checkTimes('joined', joined);
}

/** In order and without repeats, so that equal corrections look equal. */
function checkTimes(name: string, value: unknown): string | null {
  if (!Array.isArray(value)) return `${name} must be a list of times`;
  if (value.length > MAX_CORRECTIONS) {
    return `${name} must have at most ${MAX_CORRECTIONS} times`;
  }
  const isAscending = value.every(
    (time, i) => Number.isFinite(time) && time >= 0 && !(time <= value[i - 1]),
  );
  return isAscending ? null : `${name} must hold ascending times from 0`;
}

function checkEchoSync(
  state: ProjectState,
  { trackId, subdivision }: { trackId: string; subdivision: unknown },
): string | null {
  if (subdivision === null) return null;
  const track = state.tracks.find((t) => t.trackId === trackId);
  if (!selectConfidentTempo(track?.tempo)) {
    return 'The tempo of this track is not known';
  }
  return checkOneOf('subdivision', subdivision, ECHO_SUBDIVISIONS);
}

function checkTrackClips(
  state: ProjectState,
  { trackId, clips }: { trackId: string; clips: unknown },
): string | null {
  if (clips === null) return null;
  const track = state.tracks.find((t) => t.trackId === trackId);
  return checkClips(clips, track?.duration);
}

export function checkBoolean(name: string, value: unknown): string | null {
  return typeof value === 'boolean' ? null : `${name} must be true or false`;
}

function checkPosition(
  state: ProjectState,
  name: string,
  value: unknown,
): string | null {
  const isInList =
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) < state.tracks.length;
  return isInList ? null : `${name} must be a position in the track list`;
}

function checkOrder(state: ProjectState, trackIds: unknown): string | null {
  const isComplete =
    Array.isArray(trackIds) &&
    trackIds.length === state.tracks.length &&
    state.tracks.every((track) => trackIds.includes(track.trackId));
  return isComplete ? null : 'The order must name every track exactly once';
}

export function checkTitle(title: unknown): string | null {
  if (typeof title !== 'string' || title.trim() === '') {
    return 'title must not be empty';
  }
  return title.length > MAX_TITLE_LENGTH
    ? `title must have at most ${MAX_TITLE_LENGTH} characters`
    : null;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
