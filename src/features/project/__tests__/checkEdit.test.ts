import { describe, expect, it } from 'vitest';
import { NO_CORRECTIONS } from '../../notes/boundaries';
import { MIN_TEMPO_CONFIDENCE } from '../../rhythm/tempo';
import { type Track } from '../../tracks/types';
import { checkEdit } from '../checkEdit';
import ProjectHistory from '../ProjectHistory';
import {
  ADD_TRACK,
  COLOR_PALETTE,
  DELETE_TRACK,
  MOVE_TRACK,
  RENAME_PROJECT,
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
} from '../projectPageReducer';

const createTrack = (trackId: string, overrides: Partial<Track> = {}) => ({
  trackId,
  color: COLOR_PALETTE[0],
  fileName: `${trackId}.wav`,
  index: 0,
  startTime: 0,
  volume: 50,
  ...overrides,
});

const state: ProjectState = {
  id: 'project',
  title: 'Song',
  nextColorId: 0,
  nextIndex: 2,
  tracks: [
    createTrack('a', {
      tempo: { bpm: 120, confidence: MIN_TEMPO_CONFIDENCE },
      echoSync: 'quarter',
    }),
    createTrack('b', { index: 1, tempo: { bpm: 120, confidence: 0.1 } }),
  ],
};

const trackId = 'a';
const effectId = 'echo';

const accepted: EditCommand[] = [
  ...[-12, 0, 12].map((semitones): EditCommand => [
    SET_TRACK_PITCH,
    { trackId, semitones },
  ]),
  [SET_TRACK_VOLUME, { trackId, volume: 0 }],
  [SET_TRACK_VOLUME, { trackId, volume: 100 }],
  [SET_TRACK_EFFECT, { trackId, effectId, amount: 0 }],
  [SET_TRACK_EFFECT, { trackId, effectId, amount: 100 }],
  [SET_TRACK_ECHO_SYNC, { trackId, subdivision: 'eighthTriplet' }],
  [SET_TRACK_ECHO_SYNC, { trackId, subdivision: null }],
  // Turning it off needs no tempo.
  [SET_TRACK_ECHO_SYNC, { trackId: 'b', subdivision: null }],
  [SET_TRACK_UNIT, { trackId, unit: 'chord' }],
  [SET_TRACK_UNIT, { trackId, unit: null }],
  [SET_TRACK_BOUNDARIES, { trackId, boundaries: NO_CORRECTIONS }],
  [
    SET_TRACK_BOUNDARIES,
    { trackId, boundaries: { split: [0, 1.5], joined: [2] } },
  ],
  [SET_TRACK_MUTE_SOLO, { trackId, mute: true, solo: true }],
  [MOVE_TRACK, { fromIndex: 0, toIndex: 1 }],
  [MOVE_TRACK, { fromIndex: 1, toIndex: 0 }],
  [SET_TRACK_ORDER, { trackIds: ['b', 'a'] }],
  [RENAME_PROJECT, { title: 'x' }],
  [RENAME_PROJECT, { title: 'x'.repeat(100) }],
  [DELETE_TRACK, { trackId }],
];

const outOfRange = [-1, 101, NaN, Infinity, '50', null, undefined];
const outOfPitch = [-13, 13, 0.5, NaN, Infinity, '1', null, undefined];
const outOfList = [-1, 2, 0.5, NaN, '0', undefined];

// Not of the command types on purpose: this is what the check is for.
const refused: unknown[] = [
  ...outOfPitch.map((semitones) => [SET_TRACK_PITCH, { trackId, semitones }]),
  [SET_TRACK_PITCH, { trackId: 'c', semitones: 1 }],
  ...outOfRange.map((volume) => [SET_TRACK_VOLUME, { trackId, volume }]),
  ...outOfRange.map((amount) => [
    SET_TRACK_EFFECT,
    { trackId, effectId, amount },
  ]),
  [SET_TRACK_EFFECT, { trackId, effectId: 'fuzz', amount: 50 }],
  [SET_TRACK_ECHO_SYNC, { trackId, subdivision: 'half' }],
  [SET_TRACK_ECHO_SYNC, { trackId }],
  [SET_TRACK_ECHO_SYNC, { trackId: 'b', subdivision: 'quarter' }],
  ...['bar', 1, undefined].map((unit) => [SET_TRACK_UNIT, { trackId, unit }]),
  ...[
    [-1],
    [NaN],
    ['1'],
    [null],
    [2, 1],
    [1, 1],
    Array.from({ length: 2001 }, (_, i) => i),
    1,
    undefined,
  ].flatMap((times) => [
    [
      SET_TRACK_BOUNDARIES,
      { trackId, boundaries: { split: times, joined: [] } },
    ],
    [
      SET_TRACK_BOUNDARIES,
      { trackId, boundaries: { split: [], joined: times } },
    ],
  ]),
  [SET_TRACK_BOUNDARIES, { trackId }],
  [SET_TRACK_BOUNDARIES, { trackId, boundaries: null }],
  [SET_TRACK_MUTE_SOLO, { trackId, mute: true }],
  [SET_TRACK_MUTE_SOLO, { trackId, mute: 1, solo: false }],
  ...outOfList.map((fromIndex) => [MOVE_TRACK, { fromIndex, toIndex: 0 }]),
  ...outOfList.map((toIndex) => [MOVE_TRACK, { fromIndex: 0, toIndex }]),
  ...[['a'], ['a', 'a'], ['a', 'c'], ['a', 'b', 'a'], [], 'ab', undefined].map(
    (trackIds) => [SET_TRACK_ORDER, { trackIds }],
  ),
  [RENAME_PROJECT, { title: ' ' }],
  [RENAME_PROJECT, { title: 'x'.repeat(101) }],
  [RENAME_PROJECT, {}],
  // Unknown tracks
  [SET_TRACK_VOLUME, { trackId: 'c', volume: 50 }],
  [SET_TRACK_EFFECT, { trackId: 'c', effectId, amount: 50 }],
  [SET_TRACK_ECHO_SYNC, { trackId: 'c', subdivision: null }],
  [SET_TRACK_MUTE_SOLO, { trackId: 'c', mute: true, solo: false }],
  [SET_TRACK_UNIT, { trackId: 'c', unit: null }],
  [SET_TRACK_BOUNDARIES, { trackId: 'c', boundaries: NO_CORRECTIONS }],
  [DELETE_TRACK, { trackId: 'c' }],
  [DELETE_TRACK, {}],
  // Not commands
  [ADD_TRACK, { trackId: 'c', volume: 50 }],
  ['toString', {}],
  [DELETE_TRACK],
  [],
  null,
  'DELETE_TRACK',
];

const show = (command: unknown) =>
  [JSON.stringify(command) ?? String(command), command] as const;

describe('checkEdit', () => {
  it.each(accepted.map(show))('accepts %s', (_name, command) => {
    expect(checkEdit(state, command as EditCommand)).toBeNull();
  });

  it.each(refused.map(show))('refuses %s', (_name, command) => {
    const history = new ProjectHistory(state);

    expect(checkEdit(state, command as EditCommand)).toEqual(
      expect.any(String),
    );
    expect(history.edit([command as EditCommand]).ok).toBe(false);
    expect(history.getState()).toBe(state);
  });
});
