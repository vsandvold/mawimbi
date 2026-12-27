import { describe, expect, it } from 'vitest';
import { type ProjectState } from '../../project/projectPageReducer';
import { describeProject } from '../describeProject';
import { runEditTool } from '../editTool';
import { EDIT_TOOL_DEFINITION } from '../editToolDefinition';
import TrackNames from '../TrackNames';
import { createProject } from './testProject';

const DRUMS = 't1';
const GUITAR = 't2';

function setUp() {
  const project = createProject();
  const trackNames = new TrackNames();
  describeProject(project.getState(), trackNames);
  const run = (...edits: unknown[]) =>
    runEditTool(project, { edits }, trackNames, 'request');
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

  it('renames the project', () => {
    const { project, run } = setUp();
    run({ type: 'rename_project', title: 'Midnight Train' });
    expect(project.getState().title).toBe('Midnight Train');
  });

  it('takes the order of the tracks from top to bottom', () => {
    const { project, trackNames, run } = setUp();

    run({ type: 'set_track_order', tracks: [GUITAR, DRUMS] });

    const text = describeProject(project.getState(), trackNames);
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

    const result = runEditTool(project, input, trackNames, 'request');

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
    ];
    const offered = edits.items.anyOf.map(({ properties }) => [
      properties.type.const,
      Object.keys(properties),
    ]);

    expect(offered).toEqual(
      examples.map((edit) => [edit.type, Object.keys(edit)]),
    );
    for (const edit of examples) expect(setUp().run(edit).isError).toBe(false);
  });
});
