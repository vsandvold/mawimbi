import { describe, expect, it } from 'vitest';
import { type ProjectState } from '../../project/projectPageReducer';
import { getClips } from '../../tracks/clips';
import { type KeptSelection } from '../../selection/keptSelection';
import { describeProject } from '../describeProject';
import { runEditTool } from '../editTool';
import { EDIT_TOOL_DEFINITION } from '../editToolDefinition';
import TrackNames from '../TrackNames';
import { findChanges } from '../projectChanges';
import {
  createKnowledge,
  createProject,
  createSound,
  DRUM_BEATS,
} from './testProject';

const DRUMS = 't1';
const GUITAR = 't2';

function setUp() {
  const project = createProject();
  const trackNames = new TrackNames();
  describeProject(project.getState(), trackNames, createKnowledge());
  const run = (...edits: unknown[]) =>
    runEditTool(project, { edits }, trackNames, createKnowledge(), 'request');
  return { project, trackNames, run };
}

const getTrack = (state: ProjectState, trackId: string) =>
  state.tracks.find((track) => track.trackId === trackId)!;

const trackEdits: [Record<string, unknown>, object][] = [
  [{ type: 'set_volume', track: DRUMS, volume: 80 }, { volume: 80 }],
  [
    { type: 'set_mute_solo', track: DRUMS, mute: true, solo: false },
    { mute: true, solo: false },
  ],
  [
    { type: 'set_effect', track: DRUMS, effect: 'echo', amount: 25 },
    { effects: { crush: 0, tone: 0, echo: 25, space: 0 } },
  ],
  [
    { type: 'set_echo_sync', track: DRUMS, subdivision: 'eighth' },
    { echoSync: 'eighth' },
  ],
  [{ type: 'set_pitch', track: DRUMS, semitones: -2 }, { pitchSemitones: -2 }],
];

describe('runEditTool', () => {
  it.each(trackEdits)('applies %j to that track only', (edit, expected) => {
    const { project, run } = setUp();
    const before = project.getState();

    const result = run(edit);

    expect(result).toMatchObject({ isError: false, message: 'Done.' });
    expect(result.changes).toHaveLength(1);
    expect(getTrack(project.getState(), 'drums')).toEqual({
      ...getTrack(before, 'drums'),
      ...expected,
    });
    expect(getTrack(project.getState(), 'guitar')).toEqual(
      getTrack(before, 'guitar'),
    );
  });

  it('turns echo sync off', () => {
    const { project, run } = setUp();
    run({ type: 'set_echo_sync', track: DRUMS, subdivision: 'eighth' });
    run({ type: 'set_echo_sync', track: DRUMS, subdivision: 'off' });
    expect(getTrack(project.getState(), 'drums').echoSync).toBeUndefined();
  });

  it('sets an effect of the whole mix, and leaves the tracks alone', () => {
    const { project, run } = setUp();
    const before = project.getState();

    const effect = { type: 'set_effect', track: 'song', effect: 'space' };
    const result = run({ ...effect, amount: 30 });

    const { tracks, mixEffects } = project.getState();
    expect(mixEffects).toEqual({ crush: 0, tone: 0, echo: 0, space: 30 });
    expect(tracks).toEqual(before.tracks);
    expect(result.changes).toEqual([{ setting: 'space', from: 0, to: 30 }]);
    expect(run({ ...effect, amount: 101 }).message).toContain('0 to 100');
  });

  it('renames the project', () => {
    const { project, run } = setUp();
    run({ type: 'rename_project', title: 'Midnight Train' });
    expect(project.getState().title).toBe('Midnight Train');
  });

  it('takes the order of the tracks from top to bottom', () => {
    const { project, trackNames, run } = setUp();

    run({ type: 'set_track_order', tracks: [GUITAR, DRUMS] });

    const text = describeProject(
      project.getState(),
      trackNames,
      createKnowledge(),
    );
    expect(text.indexOf('guitar.wav')).toBeLessThan(text.indexOf('drums.wav'));
    expect(text.indexOf('guitar.wav')).toBeGreaterThan(0);
  });

  it.each<[string, unknown, string]>([
    ['no list', { edits: 'all' }, 'list'],
    ['no object', null, 'list'],
    ['an edit that is no object', { edits: [null] }, 'edit 1'],
    [
      'deleting, which is not offered',
      { edits: [{ type: 'DELETE_TRACK', track: DRUMS }] },
      'Unknown type',
    ],
    ['an inherited name', { edits: [{ type: 'toString' }] }, 'Unknown type'],
    [
      'an unknown track',
      { edits: [{ type: 'set_volume', track: 't9', volume: 1 }] },
      'no track t9',
    ],
    [
      'the real id of a track',
      { edits: [{ type: 'set_volume', track: 'drums', volume: 1 }] },
      'no track drums',
    ],
    [
      'NaN',
      { edits: [{ type: 'set_volume', track: DRUMS, volume: NaN }] },
      'volume',
    ],
    [
      'a missing value',
      { edits: [{ type: 'set_mute_solo', track: DRUMS, mute: true }] },
      'solo',
    ],
    [
      'too much pitch',
      { edits: [{ type: 'set_pitch', track: DRUMS, semitones: 24 }] },
      'semitones',
    ],
    [
      'sync without a tempo',
      {
        edits: [
          { type: 'set_echo_sync', track: GUITAR, subdivision: 'eighth' },
        ],
      },
      'tempo',
    ],
    [
      'an incomplete order',
      { edits: [{ type: 'set_track_order', tracks: [DRUMS] }] },
      'every track',
    ],
    [
      'an order with a track twice',
      { edits: [{ type: 'set_track_order', tracks: [DRUMS, DRUMS] }] },
      'every track',
    ],
    [
      'an order with an unknown track',
      { edits: [{ type: 'set_track_order', tracks: [DRUMS, 't9'] }] },
      'no track t9',
    ],
    [
      'a good edit before a bad one',
      {
        edits: [
          { type: 'set_volume', track: DRUMS, volume: 1 },
          { type: 'set_volume', track: DRUMS, volume: 101 },
        ],
      },
      'edit 2',
    ],
  ])('refuses %s, says why and changes nothing', (_name, input, reason) => {
    const { project, trackNames } = setUp();
    const before = project.getState();

    const result = runEditTool(
      project,
      input,
      trackNames,
      createKnowledge(),
      'request',
    );

    expect(result).toMatchObject({ isError: true, changes: [] });
    expect(result.message).toContain(reason);
    expect(project.getState()).toBe(before);
    expect(project.canUndo).toBe(false);
  });

  it('says when nothing changed', () => {
    const { run } = setUp();
    const result = run({ type: 'set_volume', track: DRUMS, volume: 50 });
    expect(result).toMatchObject({ isError: false, changes: [] });
    expect(result.message).toContain('Nothing changed');
  });
});

/** By time, which works without knowing beats or notes. */
const FIRST_BAR = { type: 'seconds', from: 0, to: 2 };

describe('edits of notes and of the arrangement', () => {
  /** Six notes in two phrases. */
  const BEGINNINGS = [10, 10.5, 11, 20, 20.5, 21];

  function setUpSong(selection: KeptSelection | null = null) {
    const project = createProject();
    const trackNames = new TrackNames();
    const knowledge = createKnowledge({
      sounds: { guitar: createSound(BEGINNINGS), drums: DRUM_BEATS },
      selection,
    });
    describeProject(project.getState(), trackNames, knowledge);
    const run = (...edits: unknown[]) =>
      runEditTool(project, { edits }, trackNames, knowledge, 'request');
    /** Of a track: from when to when it plays what of its recording. */
    const plays = (trackId: string) =>
      getClips(getTrack(project.getState(), trackId)).map(
        ({ start, offset, length }) =>
          [start, start + length, offset].map((time) =>
            Number(time.toFixed(1)),
          ),
      );
    return { project, run, plays };
  }

  const SELECTION = { type: 'selection' };
  const seconds = (from: number, to: number) => ({ type: 'seconds', from, to });
  const notes = (...numbers: number[]) => ({ type: 'notes', numbers });
  const repeat = { type: 'repeat', times: null, until_second: null };
  const move = { type: 'move', copy: false };
  const partEcho = { type: 'set_part_effect', effect: 'echo', amount: 30 };
  const PART: KeptSelection = { kind: 'song', start: 32, end: 48 };

  it('takes time out of all tracks, in one undo step', () => {
    const { project, run, plays } = setUpSong();
    const before = project.getState();

    const result = run({
      type: 'remove',
      track: 'song',
      what: seconds(30, 40),
    });

    expect(plays('drums')).toEqual([
      [0, 30, 0],
      [30, 170, 40],
    ]);
    expect(plays('guitar')).toEqual(plays('drums'));
    expect(result.message).toContain('"lengthSeconds":170');
    expect(result.changes.map(({ trackId }) => trackId)).toEqual([
      'guitar',
      'drums',
    ]);
    project.undo();
    expect(findChanges(before, project.getState())).toEqual([]);
  });

  it('leaves silence in a single track', () => {
    const { run, plays } = setUpSong(PART);
    run({ type: 'remove', track: DRUMS, what: SELECTION });
    expect(plays('drums')).toEqual([
      [0, 32, 0],
      [48, 180, 48],
    ]);
    expect(plays('guitar')).toEqual([[0, 180, 0]]);
  });

  it('counts beats from 1', () => {
    const { run, plays } = setUpSong();
    run({
      type: 'remove',
      track: DRUMS,
      what: { type: 'beats', from: 1, to: 17 },
    });
    expect(plays('drums')).toEqual([[8, 180, 8]]);
  });

  it('repeats a part of the song after itself', () => {
    const { run, plays } = setUpSong(PART);
    run({ ...repeat, track: 'song', what: SELECTION, times: 2 });
    expect(plays('drums')).toEqual([
      [0, 48, 0],
      [48, 64, 32],
      [64, 212, 32],
    ]);
  });

  it('repeats a part of a track until a time, and goes on from there', () => {
    const { run, plays } = setUpSong();
    run({
      ...repeat,
      track: DRUMS,
      what: seconds(0, 8),
      until_second: 20,
    });
    expect(plays('drums')).toEqual([
      [0, 8, 0],
      [8, 16, 0],
      [16, 20, 0],
      [20, 180, 20],
    ]);
  });

  it('moves a part of the song, and copies it', () => {
    const moved = setUpSong(PART);
    const end = { type: 'second', value: 180 };
    moved.run({ ...move, track: 'song', what: SELECTION, to: end });
    expect(moved.plays('drums')).toEqual([
      [0, 32, 0],
      [32, 164, 48],
      [164, 180, 32],
    ]);

    const copied = setUpSong(PART);
    const start = { type: 'beat', value: 1 };
    copied.run({
      ...move,
      track: 'song',
      what: SELECTION,
      to: start,
      copy: true,
    });
    expect(copied.plays('drums')).toEqual([
      [0, 16, 32],
      [16, 196, 0],
    ]);
  });

  it('removes and restores a note by its number', () => {
    const { project, run, plays } = setUpSong();
    run({ type: 'remove', track: GUITAR, what: notes(2) });
    expect(plays('guitar')).toEqual([
      [0, 10.5, 0],
      [11, 180, 11],
    ]);

    // Its number stays, although it is silent.
    run({ type: 'restore', track: GUITAR, what: notes(2) });
    expect(getTrack(project.getState(), 'guitar').clips).toBeUndefined();
  });

  it('restores a note to where the song has it now', () => {
    const { run, plays } = setUpSong();
    const intro = { type: 'remove', track: 'song', what: seconds(0, 5) };
    run(intro, {
      type: 'change_volume',
      track: GUITAR,
      what: notes(2),
      decibels: -6,
    });
    expect(plays('guitar')).toHaveLength(3);

    run({ type: 'restore', track: GUITAR, what: notes(2) });
    expect(plays('guitar')).toEqual([[0, 175, 5]]);
  });

  it('changes the volume, pitch and length of a phrase or a selected note', () => {
    const { project, run } = setUpSong({
      kind: 'notes',
      trackId: 'guitar',
      notes: [{ eventStart: 10.5, start: 10.5 }],
    });
    run(
      { type: 'change_pitch', track: GUITAR, what: SELECTION, semitones: 2 },
      { type: 'change_length', track: GUITAR, what: SELECTION, factor: 1.5 },
      {
        type: 'change_volume',
        track: GUITAR,
        what: { type: 'phrase', number: 2 },
        decibels: -4,
      },
    );

    const { clips } = getTrack(project.getState(), 'guitar');
    expect(clips).toMatchObject([
      { start: 0 },
      { start: 10.49, semitones: 2, stretch: 1.5 },
      { offset: 10.99 },
      { offset: 19.99, gainDb: -4 },
    ]);
  });

  it('moves a note, and all of a track, by beats', () => {
    const { run, plays } = setUpSong();
    const to = { type: 'beats_later', value: 1 };
    run({ ...move, track: DRUMS, what: { type: 'everything' }, to });
    expect(plays('drums')).toEqual([[0.5, 180.5, 0]]);

    const half = { type: 'beats_later', value: 0.5 };
    run({ ...move, track: GUITAR, what: notes(6), to: half });
    expect(plays('guitar').at(-1)).toEqual([21.2, 180.3, 21]);
  });

  it('gives notes the same amount of an effect, whatever each had', () => {
    const { project, run } = setUpSong();
    const echo = { type: 'set_part_effect', track: GUITAR, effect: 'echo' };
    const phrase = { type: 'phrase', number: 1 };
    run({ ...echo, what: notes(2), amount: 80 });

    const result = run({ ...echo, what: phrase, amount: 30 });

    const guitar = () => getTrack(project.getState(), 'guitar').clips;
    expect(guitar()).toMatchObject([
      { offset: 0, length: 9.99 },
      { offset: 9.99, length: expect.closeTo(10), echo: 30 },
      { offset: 19.99 },
    ]);
    expect(result.message).toContain(
      '"partEffects":[{"seconds":[9.99,19.99],"notes":"1-3","echo":30}]',
    );
    run({ ...echo, what: phrase, amount: 0 });
    expect(guitar()).toBeUndefined();
  });

  it('gives a part of all tracks an effect', () => {
    const { project, run } = setUpSong(PART);
    const tone = { type: 'set_part_effect', effect: 'tone', amount: 40 };

    run({ ...tone, track: 'song', what: SELECTION });

    const { tracks, mixEffects } = project.getState();
    expect(mixEffects).toBeUndefined();
    for (const { clips } of tracks) {
      expect(clips!.map(({ tone }) => tone)).toEqual([
        undefined,
        40,
        undefined,
      ]);
      expect(clips![1].start).toBeCloseTo(32, 1);
      expect(clips![2].start).toBeCloseTo(48, 1);
    }
  });

  it('fades all tracks', () => {
    const { project, run } = setUpSong();
    run({
      type: 'fade',
      track: 'song',
      what: seconds(175, 180),
      direction: 'out',
    });
    const { mixCurves, tracks } = project.getState();
    expect(mixCurves!.volume).toMatchObject([{ end: 180, from: 1, to: 0 }]);
    expect(mixCurves!.volume![0].start).toBeCloseTo(175, 1);
    expect(tracks.every(({ clips }) => clips === undefined)).toBe(true);

    const what = seconds(170, 180);
    expect(run({ type: 'unfade', track: 'song', what }).isError).toBe(false);
    expect(project.getState().mixCurves).toBeUndefined();
    expect(run({ type: 'unfade', track: 'song', what }).isError).toBe(true);
  });

  it('builds each edit on the one before it', () => {
    const { run, plays } = setUpSong();
    const first = { type: 'remove', track: 'song', what: seconds(0, 10) };
    run(first, first);
    expect(plays('drums')).toEqual([[0, 160, 20]]);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['a note that is not there', { what: notes(7) }, 'only 1 to 6'],
    [
      'a phrase that is not there',
      { what: { type: 'phrase', number: 3 } },
      '1 to 2',
    ],
    ['a time after the song', { what: seconds(200, 210) }, 'ends at 180.0'],
    ['a time before it', { what: seconds(-1, 10) }, 'begins at 0'],
    ['an end before the beginning', { what: seconds(20, 10) }, 'after "from"'],
    [
      'a beat that is not there',
      { what: { type: 'beats', from: 0, to: 4 } },
      '360 beats',
    ],
    ['a selection without any', { what: SELECTION }, 'Nothing is selected'],
    ['notes of the song', { track: 'song', what: notes(1) }, 'one track'],
    ['an unknown track', { track: 't9' }, 'no track t9'],
    [
      'a pitch for the song',
      { type: 'change_pitch', track: 'song' },
      'one track',
    ],
    [
      'the pitch of a hit',
      { type: 'change_pitch', track: DRUMS, semitones: 1 },
      'hits',
    ],
    ['too long a note', { type: 'change_length', factor: 3 }, '0.5 to 2'],
    [
      'the length of a track',
      { type: 'change_length', factor: 2, what: { type: 'everything' } },
      'whole track',
    ],
    [
      'an effect of a whole track as one of a part',
      { ...partEcho, what: { type: 'everything' } },
      'use set_effect',
    ],
    [
      'an effect of the whole song as one of a part',
      { ...partEcho, track: 'song', what: { type: 'everything' } },
      'use set_effect',
    ],
    ['too much of an effect', { ...partEcho, amount: 101 }, '0 to 100'],
    ['an unknown effect', { ...partEcho, effect: 'gainDb' }, 'one of: crush'],
    ['no number of copies', { ...repeat }, 'times'],
    [
      'a move to where it is',
      { ...move, track: 'song', to: { type: 'second', value: 1 } },
      'there already',
    ],
  ])('refuses %s, says why and changes nothing', (_name, edit, reason) => {
    const { project, run } = setUpSong();
    const before = project.getState();
    const good = { type: 'remove', track: GUITAR, what: notes(1) };

    const result = run(good, {
      type: 'remove',
      track: GUITAR,
      what: FIRST_BAR,
      ...edit,
    });

    expect(result).toMatchObject({ isError: true, changes: [] });
    expect(result.message).toContain('edit 2');
    expect(result.message).toContain(reason);
    expect(project.getState()).toBe(before);
  });

  it('knows neither notes nor beats before they are found', () => {
    const { run } = setUp();
    const noNotes = run({ type: 'remove', track: GUITAR, what: notes(1) });
    expect(noNotes.message).toContain('not known yet');
    const beats = { type: 'beats', from: 1, to: 5 };
    const noBeats = run({ type: 'remove', track: 'song', what: beats });
    expect(noBeats.message).toContain('Use seconds');
  });
});

describe('EDIT_TOOL_DEFINITION', () => {
  type EditSchema = {
    properties: Record<string, object> & { type: { const: string } };
  };
  const { edits } = EDIT_TOOL_DEFINITION.input_schema.properties as {
    edits: { items: { anyOf: EditSchema[] } };
  };

  it('offers exactly the edits that the tool carries out', () => {
    const examples = [
      ...trackEdits.map(([edit]) => edit),
      { type: 'rename_project', title: 'Song' },
      { type: 'set_track_order', tracks: [GUITAR, DRUMS] },
      { type: 'remove', track: 'song', what: FIRST_BAR },
      { type: 'restore', track: DRUMS, what: { type: 'everything' } },
      {
        type: 'repeat',
        track: 'song',
        what: FIRST_BAR,
        times: 1,
        until_second: null,
      },
      {
        type: 'move',
        track: 'song',
        what: FIRST_BAR,
        to: { type: 'second', value: 180 },
        copy: false,
      },
      {
        type: 'change_volume',
        track: GUITAR,
        what: FIRST_BAR,
        decibels: -3,
      },
      { type: 'change_pitch', track: GUITAR, what: FIRST_BAR, semitones: 2 },
      { type: 'change_length', track: GUITAR, what: FIRST_BAR, factor: 1.5 },
      {
        type: 'set_part_effect',
        track: 'song',
        what: FIRST_BAR,
        effect: 'echo',
        amount: 30,
      },
      { type: 'fade', track: 'song', what: FIRST_BAR, direction: 'in' },
      { type: 'unfade', track: 'song', what: FIRST_BAR },
    ];
    const offered = edits.items.anyOf.map(({ properties }) => [
      properties.type.const,
      Object.keys(properties),
    ]);

    expect(offered).toEqual(
      examples.map((edit) => [edit.type, Object.keys(edit)]),
    );
    for (const edit of examples) {
      const { run } = setUp();
      // There has to be a fade that can be taken away.
      if (edit.type === 'unfade') run(examples.at(-2)!);
      expect(run(edit).isError).toBe(false);
    }
  });
});
