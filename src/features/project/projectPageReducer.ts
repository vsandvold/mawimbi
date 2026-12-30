import { type Clip } from '../tracks/clips';
import { type Curves } from '../tracks/curves';
import {
  DEFAULT_EFFECT_AMOUNTS,
  EFFECT_ORDER,
  type EffectAmounts,
  type EffectId,
  MIN_EFFECT_AMOUNT,
} from '../tracks/EffectsChain';
import { type EchoSubdivision } from '../tracks/echoSync';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type InstrumentLabel } from '../classification/instrumentLabels';
import {
  hasCorrections,
  NO_CORRECTIONS,
  type Boundaries,
} from '../tracks/boundaries';
import { type EventUnit } from '../tracks/eventUnit';
import { type TrackTempo } from '../rhythm/tempo';
import {
  DEFAULT_VOLUME,
  type Track,
  type TrackColor,
  type TrackId,
} from '../tracks/types';

export type { Track, TrackColor };

export type ProjectState = {
  id: string;
  nextColorId: number;
  nextIndex: number;
  title: string;
  tracks: Track[];
  // Of the whole mix, on top of those of the tracks. Absent while all are off.
  mixEffects?: EffectAmounts;
  // Likewise. The fades of the mix.
  mixCurves?: Curves;
};

type AddTrackPayload = {
  trackId: TrackId;
  fileName?: string;
  startTime?: number;
  /** Without it, the track could not be cut. */
  duration: number;
  // The level that loudness normalization gave it. Without it, undoing the
  // first volume change would have nothing to go back to.
  volume: number;
};

// Brings back a deleted track as it was, where it was. Only undo and redo use
// it, so that redoing an upload is not a new upload.
type RestoreTrackPayload = {
  track: Track;
  position: number;
};

type DeleteTrackPayload = {
  trackId: TrackId;
};

type MoveTrackPayload = {
  fromIndex: number;
  toIndex: number;
};

// All tracks, in the order of `ProjectState.tracks`. Unlike the positions of
// `MoveTrackPayload`, it means the same wherever it stands in a list of
// commands, which makes it hard for the agent to get wrong (spec 012).
type SetTrackOrderPayload = {
  trackIds: TrackId[];
};

type SetInstrumentPayload = {
  trackId: TrackId;
  instrument: InstrumentLabel;
};

// The user's own choice, which can be undone. `SET_INSTRUMENT` is what the
// classification found. `null` is a track without one.
type ChooseInstrumentPayload = {
  trackId: TrackId;
  instrument: InstrumentLabel | null;
};

// Background-computed like SET_INSTRUMENT, not user-authored: the rhythm
// worker produces it and `useTempoSync` forwards it. Deliberately absent
// from `reverseProjectAction` — undoing a user's own gesture must never step
// back through an estimate they never made.
type SetTrackTempoPayload = {
  trackId: TrackId;
  tempo: TrackTempo;
};

// For tracks saved before `ADD_TRACK` carried a volume. A volume that is there
// stays.
type SetInitialVolumePayload = {
  trackId: TrackId;
  volume: number;
};

// For tracks saved before `ADD_TRACK` carried a duration. Clips refer to the
// one that is there, so it stays.
type SetTrackDurationPayload = {
  trackId: TrackId;
  duration: number;
};

// The whole list, so that undo is exact whatever was done to it. `null` stands
// for the recording as it is.
type SetTrackClipsPayload = {
  trackId: TrackId;
  clips: Clip[] | null;
};

// All of them, as with clips. `null` is without any.
type SetTrackCurvesPayload = {
  trackId: TrackId;
  curves: Curves | null;
};

type SetMixCurvesPayload = {
  curves: Curves | null;
};

type SetTrackEffectPayload = {
  trackId: TrackId;
  effectId: EffectId;
  amount: number;
};

type SetMixEffectPayload = {
  effectId: EffectId;
  amount: number;
};

// Tempo-synced Echo (spec 007 Goal 5, #560). `null` turns sync off — back
// to the fixed delay. One dispatch per tap of the subdivision control, so a
// gesture is one undo step.
type SetTrackEchoSyncPayload = {
  trackId: TrackId;
  subdivision: EchoSubdivision | null;
};

type SetTrackPitchPayload = {
  trackId: TrackId;
  semitones: number;
};

// `null` lets Mawimbi choose again.
type SetTrackUnitPayload = {
  trackId: TrackId;
  unit: EventUnit | null;
};

// All corrections of the track, so that undo needs no reverse for each kind.
type SetTrackBoundariesPayload = {
  trackId: TrackId;
  boundaries: Boundaries;
};

type SetTrackVolumePayload = {
  trackId: TrackId;
  volume: number;
};

// One action for both fields — the mute/solo cycle (on → solo → mute → on)
// changes both in a single user gesture, and two separate dispatches would
// push two undo-stack entries for one click, needing two undos to reverse.
type SetTrackMuteSoloPayload = {
  trackId: TrackId;
  mute: boolean;
  solo: boolean;
};

type RenameProjectPayload = {
  title: string;
};

// What a user or the agent can ask for. Plain data that goes through
// `ProjectHistory.edit`, which checks it (spec 011, decision 1).
export type EditCommand =
  | [typeof CHOOSE_INSTRUMENT, ChooseInstrumentPayload]
  | [typeof DELETE_TRACK, DeleteTrackPayload]
  | [typeof MOVE_TRACK, MoveTrackPayload]
  | [typeof SET_TRACK_ORDER, SetTrackOrderPayload]
  | [typeof SET_TRACK_EFFECT, SetTrackEffectPayload]
  | [typeof SET_MIX_EFFECT, SetMixEffectPayload]
  | [typeof SET_TRACK_ECHO_SYNC, SetTrackEchoSyncPayload]
  | [typeof SET_TRACK_PITCH, SetTrackPitchPayload]
  | [typeof SET_TRACK_CLIPS, SetTrackClipsPayload]
  | [typeof SET_TRACK_CURVES, SetTrackCurvesPayload]
  | [typeof SET_MIX_CURVES, SetMixCurvesPayload]
  | [typeof SET_TRACK_UNIT, SetTrackUnitPayload]
  | [typeof SET_TRACK_BOUNDARIES, SetTrackBoundariesPayload]
  | [typeof SET_TRACK_VOLUME, SetTrackVolumePayload]
  | [typeof SET_TRACK_MUTE_SOLO, SetTrackMuteSoloPayload]
  | [typeof RENAME_PROJECT, RenameProjectPayload];

// What the app reports itself, through `ProjectHistory.dispatch`.
export type ReportedAction =
  | [typeof ADD_TRACK, AddTrackPayload]
  | [typeof SET_INSTRUMENT, SetInstrumentPayload]
  | [typeof SET_TRACK_TEMPO, SetTrackTempoPayload]
  | [typeof SET_INITIAL_VOLUME, SetInitialVolumePayload]
  | [typeof SET_TRACK_DURATION, SetTrackDurationPayload];

export type ProjectAction =
  EditCommand | ReportedAction | [typeof RESTORE_TRACK, RestoreTrackPayload];

export const COLOR_PALETTE: TrackColor[] = [
  { r: 77, g: 238, b: 234 },
  { r: 116, g: 238, b: 21 },
  { r: 255, g: 231, b: 0 },
  { r: 240, g: 0, b: 255 },
  { r: 0, g: 30, b: 255 },
];

export const ADD_TRACK = 'ADD_TRACK';
export const RESTORE_TRACK = 'RESTORE_TRACK';
export const DELETE_TRACK = 'DELETE_TRACK';
export const MOVE_TRACK = 'MOVE_TRACK';
export const SET_TRACK_ORDER = 'SET_TRACK_ORDER';
export const SET_INSTRUMENT = 'SET_INSTRUMENT';
export const CHOOSE_INSTRUMENT = 'CHOOSE_INSTRUMENT';
export const SET_TRACK_TEMPO = 'SET_TRACK_TEMPO';
export const SET_INITIAL_VOLUME = 'SET_INITIAL_VOLUME';
export const SET_TRACK_DURATION = 'SET_TRACK_DURATION';
export const SET_TRACK_CLIPS = 'SET_TRACK_CLIPS';
export const SET_TRACK_CURVES = 'SET_TRACK_CURVES';
export const SET_MIX_CURVES = 'SET_MIX_CURVES';
export const SET_TRACK_EFFECT = 'SET_TRACK_EFFECT';
export const SET_MIX_EFFECT = 'SET_MIX_EFFECT';
export const SET_TRACK_ECHO_SYNC = 'SET_TRACK_ECHO_SYNC';
export const SET_TRACK_PITCH = 'SET_TRACK_PITCH';
export const SET_TRACK_UNIT = 'SET_TRACK_UNIT';
export const SET_TRACK_BOUNDARIES = 'SET_TRACK_BOUNDARIES';
export const SET_TRACK_VOLUME = 'SET_TRACK_VOLUME';
export const SET_TRACK_MUTE_SOLO = 'SET_TRACK_MUTE_SOLO';
export const RENAME_PROJECT = 'RENAME_PROJECT';

export function createInitialState(id: string): ProjectState {
  return {
    id,
    nextColorId: Math.floor(Math.random() * Math.floor(COLOR_PALETTE.length)),
    nextIndex: 0,
    title: 'New project',
    tracks: [],
  };
}

export function projectReducer(
  state: ProjectState,
  action: ProjectAction,
): ProjectState {
  switch (action[0]) {
    case ADD_TRACK:
      return addTrack(state, action[1]);
    case RESTORE_TRACK:
      return restoreTrack(state, action[1]);
    case DELETE_TRACK:
      return deleteTrack(state, action[1]);
    case MOVE_TRACK:
      return { ...state, tracks: moveTrack(state.tracks, action[1]) };
    case SET_TRACK_ORDER:
      return { ...state, tracks: orderTracks(state.tracks, action[1]) };
    case SET_INSTRUMENT:
    case CHOOSE_INSTRUMENT:
      return setInstrument(state, action[1]);
    case SET_TRACK_TEMPO:
      return setTrackTempo(state, action[1]);
    case SET_INITIAL_VOLUME:
      return setInitialVolume(state, action[1]);
    case SET_TRACK_DURATION:
      return setTrackDuration(state, action[1]);
    case SET_TRACK_CLIPS:
      return setTrackClips(state, action[1]);
    case SET_TRACK_CURVES:
      return setTrackCurves(state, action[1]);
    case SET_MIX_CURVES:
      return setMixCurves(state, action[1]);
    case SET_TRACK_EFFECT:
      return setTrackEffect(state, action[1]);
    case SET_MIX_EFFECT:
      return setMixEffect(state, action[1]);
    case SET_TRACK_ECHO_SYNC:
      return setTrackEchoSync(state, action[1]);
    case SET_TRACK_PITCH:
      return setTrackPitch(state, action[1]);
    case SET_TRACK_UNIT:
      return setTrackUnit(state, action[1]);
    case SET_TRACK_BOUNDARIES:
      return setTrackBoundaries(state, action[1]);
    case SET_TRACK_VOLUME:
      return setTrackVolume(state, action[1]);
    case SET_TRACK_MUTE_SOLO:
      return setTrackMuteSolo(state, action[1]);
    case RENAME_PROJECT:
      return { ...state, title: action[1].title };
    default:
      throw new Error();
  }
}

export function reverseProjectAction(
  state: ProjectState,
  action: ProjectAction,
): ProjectAction | null {
  switch (action[0]) {
    case ADD_TRACK:
      return [DELETE_TRACK, { trackId: action[1].trackId }];
    case RESTORE_TRACK:
      return [DELETE_TRACK, { trackId: action[1].track.trackId }];
    case DELETE_TRACK: {
      const position = state.tracks.findIndex(
        (t) => t.trackId === action[1].trackId,
      );
      if (position === -1) return null;
      return [RESTORE_TRACK, { track: state.tracks[position], position }];
    }
    case CHOOSE_INSTRUMENT: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        CHOOSE_INSTRUMENT,
        { trackId, instrument: track.instrument ?? null },
      ];
    }
    case MOVE_TRACK:
      return [
        MOVE_TRACK,
        { fromIndex: action[1].toIndex, toIndex: action[1].fromIndex },
      ];
    case SET_TRACK_ORDER:
      return [
        SET_TRACK_ORDER,
        { trackIds: state.tracks.map((track) => track.trackId) },
      ];
    case SET_TRACK_EFFECT: {
      const { trackId, effectId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      const previousAmount =
        track.effects?.[effectId] ?? DEFAULT_EFFECT_AMOUNTS[effectId];
      return [SET_TRACK_EFFECT, { trackId, effectId, amount: previousAmount }];
    }
    case SET_MIX_EFFECT: {
      const { effectId } = action[1];
      const { mixEffects = DEFAULT_EFFECT_AMOUNTS } = state;
      return [SET_MIX_EFFECT, { effectId, amount: mixEffects[effectId] }];
    }
    case SET_TRACK_ECHO_SYNC: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        SET_TRACK_ECHO_SYNC,
        { trackId, subdivision: track.echoSync ?? null },
      ];
    }
    case SET_TRACK_PITCH: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        SET_TRACK_PITCH,
        { trackId, semitones: track.pitchSemitones ?? ORIGINAL_PITCH },
      ];
    }
    case SET_TRACK_CLIPS: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [SET_TRACK_CLIPS, { trackId, clips: track.clips ?? null }];
    }
    case SET_TRACK_CURVES: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [SET_TRACK_CURVES, { trackId, curves: track.curves ?? null }];
    }
    case SET_MIX_CURVES:
      return [SET_MIX_CURVES, { curves: state.mixCurves ?? null }];
    case SET_TRACK_UNIT: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [SET_TRACK_UNIT, { trackId, unit: track.unit ?? null }];
    }
    case SET_TRACK_BOUNDARIES: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        SET_TRACK_BOUNDARIES,
        { trackId, boundaries: track.boundaries ?? NO_CORRECTIONS },
      ];
    }
    case SET_TRACK_VOLUME: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        SET_TRACK_VOLUME,
        { trackId, volume: track.volume ?? DEFAULT_VOLUME },
      ];
    }
    case SET_TRACK_MUTE_SOLO: {
      const { trackId } = action[1];
      const track = state.tracks.find((t) => t.trackId === trackId);
      if (!track) return null;
      return [
        SET_TRACK_MUTE_SOLO,
        {
          trackId,
          mute: track.mute ?? false,
          solo: track.solo ?? false,
        },
      ];
    }
    case RENAME_PROJECT:
      return [RENAME_PROJECT, { title: state.title }];
    default:
      return null;
  }
}

function addTrack(state: ProjectState, payload: AddTrackPayload): ProjectState {
  return {
    ...state,
    nextColorId: (state.nextColorId + 1) % COLOR_PALETTE.length,
    nextIndex: state.nextIndex + 1,
    tracks: reindex([
      ...state.tracks,
      createTrack(state.tracks.length, state.nextColorId, payload),
    ]),
  };
}

function restoreTrack(
  state: ProjectState,
  { track, position }: RestoreTrackPayload,
): ProjectState {
  return {
    ...state,
    tracks: reindex(state.tracks.toSpliced(position, 0, track)),
  };
}

function deleteTrack(
  state: ProjectState,
  payload: DeleteTrackPayload,
): ProjectState {
  return {
    ...state,
    tracks: reindex(state.tracks.filter((t) => t.trackId !== payload.trackId)),
  };
}

function createTrack(
  index: number,
  colorIdx: number,
  { trackId, fileName, startTime, duration, volume }: AddTrackPayload,
): Track {
  return {
    color: COLOR_PALETTE[colorIdx],
    fileName: fileName ?? '',
    trackId,
    index,
    startTime: startTime ?? 0,
    duration,
    volume,
    mute: false,
    solo: false,
    effects: DEFAULT_EFFECT_AMOUNTS,
  };
}

function setInstrument(
  state: ProjectState,
  { trackId, instrument }: SetInstrumentPayload | ChooseInstrumentPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId
        ? { ...track, instrument: instrument ?? undefined }
        : track,
    ),
  };
}

function setTrackTempo(
  state: ProjectState,
  { trackId, tempo }: SetTrackTempoPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, tempo } : track,
    ),
  };
}

function setInitialVolume(
  state: ProjectState,
  { trackId, volume }: SetInitialVolumePayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId && track.volume === undefined
        ? { ...track, volume }
        : track,
    ),
  };
}

function setTrackDuration(
  state: ProjectState,
  { trackId, duration }: SetTrackDurationPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId && track.duration === undefined
        ? { ...track, duration }
        : track,
    ),
  };
}

function setTrackClips(
  state: ProjectState,
  { trackId, clips }: SetTrackClipsPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId
        ? { ...track, clips: clips ?? undefined }
        : track,
    ),
  };
}

function setTrackCurves(
  state: ProjectState,
  { trackId, curves }: SetTrackCurvesPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? withCurves(track, 'curves', curves) : track,
    ),
  };
}

function setMixCurves(
  state: ProjectState,
  { curves }: SetMixCurvesPayload,
): ProjectState {
  return withCurves(state, 'mixCurves', curves);
}

/** Without any, it is as if it had never had one. */
function withCurves<Field extends 'curves' | 'mixCurves', T extends object>(
  owner: T & { [key in Field]?: Curves },
  field: Field,
  curves: Curves | null,
): T {
  const others = { ...owner };
  delete others[field];
  const isAny = curves?.volume?.length || curves?.partVolume?.length;
  return isAny ? { ...others, [field]: curves } : others;
}

function setTrackVolume(
  state: ProjectState,
  { trackId, volume }: SetTrackVolumePayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, volume } : track,
    ),
  };
}

function setTrackMuteSolo(
  state: ProjectState,
  { trackId, mute, solo }: SetTrackMuteSoloPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, mute, solo } : track,
    ),
  };
}

function setTrackEffect(
  state: ProjectState,
  { trackId, effectId, amount }: SetTrackEffectPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId
        ? {
            ...track,
            effects: {
              ...(track.effects ?? DEFAULT_EFFECT_AMOUNTS),
              [effectId]: amount,
            },
          }
        : track,
    ),
  };
}

function setMixEffect(
  { mixEffects = DEFAULT_EFFECT_AMOUNTS, ...state }: ProjectState,
  { effectId, amount }: SetMixEffectPayload,
): ProjectState {
  const changed = { ...mixEffects, [effectId]: amount };
  const isOff = EFFECT_ORDER.every((id) => changed[id] === MIN_EFFECT_AMOUNT);
  return isOff ? state : { ...state, mixEffects: changed };
}

function setTrackEchoSync(
  state: ProjectState,
  { trackId, subdivision }: SetTrackEchoSyncPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId
        ? { ...track, echoSync: subdivision ?? undefined }
        : track,
    ),
  };
}

function setTrackPitch(
  state: ProjectState,
  { trackId, semitones }: SetTrackPitchPayload,
): ProjectState {
  const pitchSemitones = semitones === ORIGINAL_PITCH ? undefined : semitones;
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, pitchSemitones } : track,
    ),
  };
}

function setTrackUnit(
  state: ProjectState,
  { trackId, unit }: SetTrackUnitPayload,
): ProjectState {
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, unit: unit ?? undefined } : track,
    ),
  };
}

function setTrackBoundaries(
  state: ProjectState,
  { trackId, boundaries }: SetTrackBoundariesPayload,
): ProjectState {
  const corrections = hasCorrections(boundaries) ? boundaries : undefined;
  return {
    ...state,
    tracks: state.tracks.map((track) =>
      track.trackId === trackId ? { ...track, boundaries: corrections } : track,
    ),
  };
}

function moveTrack(
  tracks: Track[],
  { fromIndex, toIndex }: MoveTrackPayload,
): Track[] {
  const updatedTracks = [...tracks];
  const [removed] = updatedTracks.splice(fromIndex, 1);
  updatedTracks.splice(toIndex, 0, removed);
  return reindex(updatedTracks);
}

function orderTracks(
  tracks: Track[],
  { trackIds }: SetTrackOrderPayload,
): Track[] {
  return reindex(
    tracks.toSorted(
      (a, b) => trackIds.indexOf(a.trackId) - trackIds.indexOf(b.trackId),
    ),
  );
}

function reindex(tracks: Track[]): Track[] {
  return tracks.map((track, index) =>
    track.index === index ? track : { ...track, index },
  );
}
