import type { Beta } from '@anthropic-ai/sdk/resources';
import { EFFECT_ORDER } from '../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS } from '../tracks/echoSync';
import { ECHO_SYNC_OFF, EDIT_TOOL_NAME } from './editTool';

const TRACK = { type: 'string', description: 'The track, such as "t1"' };

const TRACK_OR_SONG = {
  type: 'string',
  description:
    'A track, such as "t1": the rest of it stays where it is. Or "song": all ' +
    'tracks, and time is taken out or put in, so the song gets shorter or ' +
    'longer',
};

const EFFECT = {
  effect: { type: 'string', enum: [...EFFECT_ORDER] },
  amount: { type: 'number', description: '0 (off) to 100' },
};

const WHAT = {
  description: 'What the edit is about',
  anyOf: [
    defineVariant('selection'),
    defineVariant('everything'),
    {
      ...defineVariant('notes', {
        numbers: { type: 'array', items: { type: 'integer' } },
      }),
      description: 'Notes, chords or hits by number. Not with "song"',
    },
    {
      ...defineVariant('phrase', { number: { type: 'integer' } }),
      description: 'Not with "song"',
    },
    {
      ...defineVariant('seconds', {
        from: { type: 'number' },
        to: { type: 'number' },
      }),
      description: 'A part of the song, by time',
    },
    {
      ...defineVariant('beats', {
        from: { type: 'number' },
        to: { type: 'number' },
      }),
      description:
        'From where beat "from" begins to where beat "to" begins. The first ' +
        'bar is from 1 to 5',
    },
  ],
};

const PLACE = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      enum: ['second', 'beat', 'seconds_later', 'beats_later'],
    },
    value: { type: 'number' },
  },
  required: ['type', 'value'],
  additionalProperties: false,
  description:
    'Where it goes: at a time or beat of the song as it is before this edit, ' +
    'or so much later than now (negative is earlier)',
};

const ARRANGING_EDITS = [
  defineVariant('remove', {
    track: { $ref: '#/$defs/trackOrSong' },
    what: { $ref: '#/$defs/what' },
  }),
  defineVariant('restore', {
    track: {
      type: 'string',
      description: 'The track. Its notes there are as they were recorded again',
    },
    what: { $ref: '#/$defs/what' },
  }),
  defineVariant('repeat', {
    track: { $ref: '#/$defs/trackOrSong' },
    what: { $ref: '#/$defs/what' },
    times: {
      type: ['integer', 'null'],
      description: 'How many copies follow it. 1 makes it heard twice',
    },
    until_second: {
      type: ['number', 'null'],
      description:
        'Instead of times, and only for one track: repeats it up to there',
    },
  }),
  defineVariant('move', {
    track: { $ref: '#/$defs/trackOrSong' },
    what: { $ref: '#/$defs/what' },
    to: PLACE,
    copy: { type: 'boolean', description: 'Leaves the original in place' },
  }),
  defineVariant('change_volume', {
    track: TRACK,
    what: { $ref: '#/$defs/what' },
    decibels: { type: 'number', description: 'Louder if positive' },
  }),
  defineVariant('change_pitch', {
    track: TRACK,
    what: { $ref: '#/$defs/what' },
    semitones: {
      type: 'integer',
      description: 'Higher if positive, counted from the pitch it has now',
    },
  }),
  defineVariant('change_length', {
    track: TRACK,
    what: { $ref: '#/$defs/what' },
    factor: {
      type: 'number',
      description: '0.5 to 2. The notes after it stay where they are',
    },
  }),
  defineVariant('set_part_effect', {
    track: {
      type: 'string',
      description: 'A track, such as "t1", or "song" for all tracks',
    },
    what: { $ref: '#/$defs/what' },
    ...EFFECT,
  }),
  defineVariant('fade', {
    track: { $ref: '#/$defs/trackOrSong' },
    what: { $ref: '#/$defs/what' },
    direction: { type: 'string', enum: ['in', 'out'] },
  }),
  {
    ...defineVariant('unfade', {
      track: { $ref: '#/$defs/trackOrSong' },
      what: { $ref: '#/$defs/what' },
    }),
    description:
      'Takes away the fades there, as listed in the project. With "song", those of the whole mix',
  },
];

/**
 * What the model is told about the tool. For the server and the evaluation
 * only: the app never sends it (spec 012, decision 1). The limits stand in the
 * descriptions, because a strict schema cannot hold them; `checkEdit` applies
 * them.
 */
export const EDIT_TOOL_DEFINITION: Beta.BetaTool = {
  name: EDIT_TOOL_NAME,
  description:
    'Changes the project. All edits are applied together, or none of them if ' +
    'one is refused; the result then says why. They are done in order, and ' +
    'times, beats and note numbers are those that the edits before leave.',
  strict: true,
  input_schema: {
    type: 'object',
    // Once for all edits, or the description would be four times as long.
    $defs: { what: WHAT, trackOrSong: TRACK_OR_SONG },
    properties: {
      edits: {
        type: 'array',
        items: {
          anyOf: [
            defineVariant('set_volume', {
              track: TRACK,
              volume: { type: 'number', description: '0 to 100' },
            }),
            defineVariant('set_mute_solo', {
              track: TRACK,
              mute: { type: 'boolean' },
              solo: { type: 'boolean' },
            }),
            defineVariant('set_effect', {
              track: {
                type: 'string',
                description:
                  'A whole track, such as "t1", or "song" for the whole mix',
              },
              ...EFFECT,
            }),
            defineVariant('set_echo_sync', {
              track: TRACK,
              subdivision: {
                type: 'string',
                enum: [...ECHO_SUBDIVISIONS, ECHO_SYNC_OFF],
                description: 'Needs a track with a known tempo, unless "off"',
              },
            }),
            defineVariant('set_pitch', {
              track: TRACK,
              semitones: {
                type: 'integer',
                description: '-12 to 12, counted from the original pitch',
              },
            }),
            defineVariant('rename_project', { title: { type: 'string' } }),
            defineVariant('set_track_order', {
              tracks: {
                type: 'array',
                items: { type: 'string' },
                description: 'Every track exactly once, from top to bottom',
              },
            }),
            ...ARRANGING_EDITS,
          ],
        },
      },
    },
    required: ['edits'],
    additionalProperties: false,
  },
};

function defineVariant(type: string, properties: Record<string, object> = {}) {
  return {
    type: 'object',
    properties: { type: { type: 'string', const: type }, ...properties },
    required: ['type', ...Object.keys(properties)],
    additionalProperties: false,
  };
}
