import type { Beta } from '@anthropic-ai/sdk/resources';
import { EFFECT_ORDER } from '../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS } from '../tracks/echoSync';
import { ECHO_SYNC_OFF, EDIT_TOOL_NAME } from './editTool';

const TRACK = { type: 'string', description: 'The track, such as "t1"' };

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
    'one is refused; the result then says why.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      edits: {
        type: 'array',
        items: {
          anyOf: [
            defineEdit('set_volume', {
              track: TRACK,
              volume: { type: 'number', description: '0 to 100' },
            }),
            defineEdit('set_mute_solo', {
              track: TRACK,
              mute: { type: 'boolean' },
              solo: { type: 'boolean' },
            }),
            defineEdit('set_effect', {
              track: TRACK,
              effect: { type: 'string', enum: [...EFFECT_ORDER] },
              amount: { type: 'number', description: '0 (off) to 100' },
            }),
            defineEdit('set_echo_sync', {
              track: TRACK,
              subdivision: {
                type: 'string',
                enum: [...ECHO_SUBDIVISIONS, ECHO_SYNC_OFF],
                description: 'Needs a track with a known tempo, unless "off"',
              },
            }),
            defineEdit('set_pitch', {
              track: TRACK,
              semitones: {
                type: 'integer',
                description: '-12 to 12, counted from the original pitch',
              },
            }),
            defineEdit('rename_project', { title: { type: 'string' } }),
            defineEdit('set_track_order', {
              tracks: {
                type: 'array',
                items: { type: 'string' },
                description: 'Every track exactly once, from top to bottom',
              },
            }),
          ],
        },
      },
    },
    required: ['edits'],
    additionalProperties: false,
  },
};

function defineEdit(type: string, properties: Record<string, object>) {
  return {
    type: 'object',
    properties: { type: { type: 'string', const: type }, ...properties },
    required: ['type', ...Object.keys(properties)],
    additionalProperties: false,
  };
}
