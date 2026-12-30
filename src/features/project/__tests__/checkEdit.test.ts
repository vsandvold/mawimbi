import { describe, expect, it } from 'vitest';
import { NO_CORRECTIONS } from '../../tracks/boundaries';
import { MIN_TEMPO_CONFIDENCE } from '../../rhythm/tempo';
import { type Track } from '../../tracks/types';
import { checkEdit } from '../checkEdit';
import ProjectHistory from '../ProjectHistory';
import {
  ADD_TRACK,
  CHOOSE_INSTRUMENT,
  COLOR_PALETTE,
  DELETE_TRACK,
  MOVE_TRACK,
  RENAME_PROJECT,
  SET_MIX_EFFECT,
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
} from '../projectPageReducer';

const createTrack = (trackId: string, overrides: Partial<Track> = {}) => ({
  trackId,
  color: COLOR_PALETTE[0],
  fileName: `${trackId}.wav`,
  index: 0,
  startTime: 0,
  volume: 50,
  duration: 10,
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
    createTrack('b', {
      index: 1,
      duration: undefined,
      tempo: { bpm: 120, confidence: 0.1 },
    }),
  ],
};

const trackId = 'a';
const effectId = 'echo';

const clip = { id: 'x', start: 0, offset: 0, length: 1 };
const clips = (...changes: object[]) => [
  SET_TRACK_CLIPS,
  { trackId, clips: changes.map((c, i) => ({ ...clip, id: `${i}`, ...c })) },
];
const many = (count: number) =>
  clips(...Array.from({ length: count }, () => ({ length: 0.05 })));

const accepted: EditCommand[] = [
  ...([
    clips(),
    clips({ start: 1e4, offset: 9.95, length: 0.05 }),
    // Adding up fractions is not exact.
    clips({ offset: 0.1, length: 9.9 + 1e-12 }),
    // They may overlap.
    clips({}, { start: 0.5 }, { start: 0.5 }),
    clips({ fadeIn: 1, fadeOut: 1, gainDb: -24 }, { fadeIn: 0, gainDb: 9 }),
    clips({ semitones: -12, stretch: 0.5 }, { semitones: 12, stretch: 2 }),
    clips({ stretch: 2, fadeIn: 2 }),
    many(2000),
  ] as EditCommand[]),
  [SET_TRACK_CLIPS, { trackId: 'b', clips: null }],
  ...[-12, 0, 12].map((semitones): EditCommand => [
    SET_TRACK_PITCH,
    { trackId, semitones },
  ]),
  [SET_TRACK_VOLUME, { trackId, volume: 0 }],
  [SET_TRACK_VOLUME, { trackId, volume: 100 }],
  [SET_TRACK_EFFECT, { trackId, effectId, amount: 0 }],
  [SET_TRACK_EFFECT, { trackId, effectId, amount: 100 }],
  [SET_MIX_EFFECT, { effectId, amount: 0 }],
  [SET_MIX_EFFECT, { effectId, amount: 100 }],
  [SET_TRACK_ECHO_SYNC, { trackId, subdivision: 'eighthTriplet' }],
  [SET_TRACK_ECHO_SYNC, { trackId, subdivision: null }],
  // Turning it off needs no tempo.
  [SET_TRACK_ECHO_SYNC, { trackId: 'b', subdivision: null }],
  [CHOOSE_INSTRUMENT, { trackId, instrument: 'drums' }],
  [CHOOSE_INSTRUMENT, { trackId, instrument: null }],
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
  ...[-1, NaN, Infinity, '0', null, undefined].flatMap((value) => [
    clips({ start: value }),
    clips({ offset: value }),
    clips({ length: value }),
  ]),
  ...[-1, 1.1, NaN, '0', null].flatMap((value) => [
    clips({ fadeIn: value }),
    clips({ fadeOut: value }),
  ]),
  ...[-25, 10, NaN, '0', null].map((gainDb) => clips({ gainDb })),
  clips({ length: 0.04 }),
  clips({ offset: 9.5 }),
  clips({ start: 1 }, { start: 0 }),
  clips({ id: 'a' }, { id: 'a' }),
  clips({ id: '' }),
  clips({ id: 1 }),
  clips({ pitch: 2 }),
  ...[-13, 13, 0.5, NaN, '1', null].map((semitones) => clips({ semitones })),
  ...[0.49, 2.01, 0, NaN, '1', null].map((stretch) => clips({ stretch })),
  clips({ stretch: 0.5, fadeOut: 0.6 }),
  clips({ toString: 1 }),
  many(2001),
  [SET_TRACK_CLIPS, { trackId, clips: [null] }],
  [SET_TRACK_CLIPS, { trackId, clips: 'all' }],
  [SET_TRACK_CLIPS, { trackId }],
  [SET_TRACK_CLIPS, { trackId: 'c', clips: null }],
  // The length of its recording is not known.
  [SET_TRACK_CLIPS, { trackId: 'b', clips: [] }],
  ...outOfPitch.map((semitones) => [SET_TRACK_PITCH, { trackId, semitones }]),
  [SET_TRACK_PITCH, { trackId: 'c', semitones: 1 }],
  ...outOfRange.map((volume) => [SET_TRACK_VOLUME, { trackId, volume }]),
  ...outOfRange.map((amount) => [
    SET_TRACK_EFFECT,
    { trackId, effectId, amount },
  ]),
  [SET_TRACK_EFFECT, { trackId, effectId: 'fuzz', amount: 50 }],
  ...outOfRange.map((amount) => [SET_MIX_EFFECT, { effectId, amount }]),
  [SET_MIX_EFFECT, { effectId: 'fuzz', amount: 50 }],
  [SET_MIX_EFFECT, { amount: 50 }],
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
  [CHOOSE_INSTRUMENT, { trackId, instrument: 'kazoo' }],
  [CHOOSE_INSTRUMENT, { trackId }],
  // Unknown tracks
  [CHOOSE_INSTRUMENT, { trackId: 'c', instrument: 'drums' }],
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
  [
    (JSON.stringify(command) ?? String(command)).slice(0, 200),
    command,
  ] as const;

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
