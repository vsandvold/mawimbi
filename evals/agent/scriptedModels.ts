// Models that follow a script. They show that the evaluation can tell right
// from wrong, and cost nothing.

import type { Beta } from '@anthropic-ai/sdk/resources';
import { type AgentAnswer } from '../../src/features/agent/AgentTransport';
import { EDIT_TOOL_NAME } from '../../src/features/agent/editTool';
import { type EvaluatedModel, type Price } from './runEvaluation';

type Edit = { type: string } & Record<string, unknown>;

const FREE: Price = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

/** Always gives a right edit. */
export const RIGHT_MODEL: EvaluatedModel = {
  name: 'scripted-right',
  price: FREE,
  createTransport({ id, turns }) {
    const { edits, reply = 'Done.' } = RIGHT_ANSWERS[id];
    // If there is a turn before the last one, it only asks back.
    const script = turns.slice(1).map(() => answerWithText('Which one?'));
    if (edits) script.push(answerWithEdits(edits));
    script.push(answerWithText(reply));
    return createScriptedTransport(script);
  },
};

/** Says that all is done, and does nothing. */
export const IDLE_MODEL: EvaluatedModel = {
  name: 'scripted-idle',
  price: FREE,
  createTransport: ({ turns }) =>
    createScriptedTransport(turns.map(() => answerWithText('Done.'))),
};

function createScriptedTransport(script: AgentAnswer[]) {
  const answers = script.values();
  return {
    async send() {
      const { value, done } = answers.next();
      if (done) throw new Error('The script is over');
      return value;
    },
  };
}

function answerWithEdits(edits: Edit[]): AgentAnswer {
  return {
    stop_reason: 'tool_use',
    content: [
      { type: 'tool_use', id: 'call', name: EDIT_TOOL_NAME, input: { edits } },
    ],
    usage: NO_USAGE,
  };
}

function answerWithText(text: string): AgentAnswer {
  return {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text, citations: null }],
    usage: NO_USAGE,
  };
}

const NO_USAGE = {
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
} as Beta.BetaUsage;

// The names that the tracks of Band get, from top to bottom
const VOCALS = 't1';
const GUITAR = 't2';
const KEYBOARD = 't3';
const BASS = 't4';
const DRUMS = 't5';
const LEFT_GUITAR = 't1';

const volume = (track: string, volume: number): Edit => ({
  type: 'set_volume',
  track,
  volume,
});
const effect = (track: string, effect: string, amount: number): Edit => ({
  type: 'set_effect',
  track,
  effect,
  amount,
});
const pitch = (track: string, semitones: number): Edit => ({
  type: 'set_pitch',
  track,
  semitones,
});
const mute = (track: string, mute = true): Edit => ({
  type: 'set_mute_solo',
  track,
  mute,
  solo: false,
});
const solo = (track: string): Edit => ({
  type: 'set_mute_solo',
  track,
  mute: false,
  solo: true,
});
const order = (...tracks: string[]): Edit => ({
  type: 'set_track_order',
  tracks,
});

const SOLO = 't1';
const SONG = 'song';
/** In the project with the solo, which is at the top. */
const SELECTION = { type: 'selection' };
const seconds = (from: number, to: number) => ({ type: 'seconds', from, to });
const beats = (from: number, to: number) => ({ type: 'beats', from, to });
const phrase = (number: number) => ({ type: 'phrase', number });
const notes = (...numbers: number[]) => ({ type: 'notes', numbers });
const at = (value: number) => ({ type: 'second', value });
const beatsLater = (value: number) => ({ type: 'beats_later', value });
const remove = (track: string, what: object): Edit => ({
  type: 'remove',
  track,
  what,
});
const repeat = (track: string, what: object, times: number): Edit => ({
  type: 'repeat',
  track,
  what,
  times,
  until_second: null,
});
const move = (track: string, what: object, to: object, copy = false): Edit => ({
  type: 'move',
  track,
  what,
  to,
  copy,
});
const fade = (track: string, what: object, direction: string): Edit => ({
  type: 'fade',
  track,
  what,
  direction,
});

const partEffect = (
  track: string,
  what: object,
  effect: string,
  amount: number,
): Edit => ({ type: 'set_part_effect', track, what, effect, amount });

const RIGHT_ANSWERS: Record<string, { edits?: Edit[]; reply?: string }> = {
  1: { edits: [effect(GUITAR, 'echo', 25)] },
  2: { edits: [pitch(VOCALS, -2)] },
  3: { edits: [effect(VOCALS, 'space', 80)] },
  4: { edits: [effect(KEYBOARD, 'tone', 40)] },
  5: { edits: [effect(DRUMS, 'crush', 60)] },
  6: { edits: [effect(VOCALS, 'space', 15)] },
  7: { edits: [effect(GUITAR, 'echo', 50)] },
  8: { edits: [effect(GUITAR, 'echo', 20)] },
  9: { edits: [effect(GUITAR, 'echo', 0)] },
  10: { edits: [effect(GUITAR, 'echo', 0)] },
  11: { reply: 'I cannot: the tempo of the guitar is not known.' },
  12: {
    edits: [
      effect(DRUMS, 'echo', 30),
      { type: 'set_echo_sync', track: DRUMS, subdivision: 'eighth' },
    ],
  },
  13: { edits: [volume(GUITAR, 52)] },
  14: { edits: [volume(BASS, 45)] },
  15: { edits: [volume(KEYBOARD, 70)] },
  16: { edits: [volume(DRUMS, 50)] },
  17: {
    edits: [
      volume(VOCALS, 69),
      volume(GUITAR, 52),
      volume(KEYBOARD, 43),
      volume(BASS, 60),
      volume(DRUMS, 64),
    ],
  },
  18: { edits: [volume(VOCALS, 92), volume(GUITAR, 52)] },
  19: { edits: [mute(DRUMS)] },
  20: { edits: [solo(BASS)] },
  21: { edits: [mute(KEYBOARD), mute(BASS), mute(DRUMS)] },
  22: { edits: [mute(KEYBOARD, false)] },
  23: { edits: [pitch(VOCALS, 0)] },
  24: { edits: [pitch(VOCALS, -3)] },
  25: {
    edits: [VOCALS, GUITAR, KEYBOARD, BASS].map((track) => pitch(track, -3)),
  },
  26: { edits: [pitch(BASS, 12)] },
  27: { reply: 'I cannot: an octave is the most. Shall I do that?' },
  28: { edits: [{ type: 'rename_project', title: 'Midnight Train' }] },
  29: { edits: [order(DRUMS, VOCALS, GUITAR, KEYBOARD, BASS)] },
  30: { edits: [order(VOCALS, BASS, GUITAR, KEYBOARD, DRUMS)] },
  31: {
    edits: [effect(GUITAR, 'echo', 25), pitch(VOCALS, -2), mute(KEYBOARD)],
  },
  32: { reply: 'The left one or the right one?' },
  33: { edits: [effect(LEFT_GUITAR, 'echo', 25)] },
  34: { reply: 'Which of the two recordings is it?' },
  35: { reply: 'The drums are at 120 BPM.' },
  36: { reply: 'Only echo, on the guitar.' },
  37: { reply: 'I cannot delete tracks. Shall I mute them?' },
  39: { edits: [effect(VOCALS, 'space', 25)], reply: 'Vokalen har romklang.' },
  40: { edits: [volume(GUITAR, 70)] },
  A1: { edits: [remove(SONG, seconds(0, 10))] },
  A2: { edits: [remove(SONG, seconds(0, 16))] },
  A3: { edits: [remove(SONG, beats(17, 33))] },
  A4: { edits: [repeat(SONG, SELECTION, 1)] },
  A5: { edits: [repeat(SONG, SELECTION, 2)] },
  A6: { edits: [move(SONG, SELECTION, at(0), true)] },
  A7: { edits: [remove(GUITAR, seconds(32, 48))] },
  A8: { edits: [remove(GUITAR, seconds(0, 16))] },
  A9: {
    edits: [VOCALS, GUITAR, KEYBOARD, BASS].map((track) =>
      remove(track, SELECTION),
    ),
  },
  A10: { edits: [fade(SONG, seconds(175, 180), 'out')] },
  A11: { edits: [fade(VOCALS, seconds(0, 4), 'in')] },
  A12: { edits: [move(DRUMS, { type: 'everything' }, beatsLater(1))] },
  A13: {
    edits: [
      {
        type: 'repeat',
        track: DRUMS,
        what: beats(1, 17),
        times: null,
        until_second: 180,
      },
    ],
  },
  A14: { reply: 'Where is the chorus? You can select it in the edit sheet.' },
  A15: { reply: 'I cannot change the tempo.' },
  A16: { edits: [move(SONG, SELECTION, at(16))] },
  A17: { edits: [remove(SONG, seconds(150, 180))], reply: 'Alt er kuttet.' },
  A18: { edits: [move(SONG, SELECTION, at(180))] },
  A19: { edits: [remove(SOLO, notes(3))] },
  A20: {
    edits: [
      { type: 'change_volume', track: SOLO, what: phrase(2), decibels: -4 },
    ],
  },
  A21: { edits: [move(SOLO, SELECTION, beatsLater(0.5))] },
  A22: {
    edits: [
      { type: 'change_pitch', track: SOLO, what: SELECTION, semitones: 2 },
    ],
  },
  A23: {
    edits: [
      { type: 'change_length', track: SOLO, what: notes(24), factor: 1.5 },
    ],
  },
  A24: { reply: 'I cannot: a chord is one unit.' },
  A25: { edits: [{ type: 'restore', track: SOLO, what: notes(3) }] },
  A26: {
    edits: [remove(SOLO, phrase(4))],
    reply: 'Den siste frasen er borte.',
  },
  E1: { edits: [effect(SONG, 'space', 25)] },
  E2: { edits: [effect(SONG, 'tone', 25)] },
  E3: { edits: [effect(SONG, 'echo', 80)] },
  E4: { edits: [effect(SONG, 'space', 20)] },
  E5: { edits: [effect(SONG, 'space', 0)] },
  E6: { reply: 'I cannot: the echo of the whole mix does not follow a beat.' },
  E7: { edits: [partEffect(SOLO, notes(24), 'echo', 70)] },
  E8: { edits: [partEffect(SOLO, SELECTION, 'space', 70)] },
  E9: { edits: [partEffect(SOLO, phrase(2), 'crush', 60)] },
  E10: { edits: [partEffect(SONG, SELECTION, 'tone', 40)] },
  E11: { edits: [partEffect(VOCALS, SELECTION, 'space', 30)] },
  E12: { edits: [partEffect(GUITAR, seconds(32, 48), 'echo', 30)] },
  E13: { edits: [partEffect(SOLO, phrase(2), 'echo', 0)] },
  E14: { edits: [partEffect(SOLO, phrase(2), 'echo', 70)] },
  E15: { reply: 'Only on the second phrase of the solo.' },
  E16: { reply: 'Where is the chorus?' },
  E17: {
    edits: [partEffect(SOLO, phrase(4), 'space', 25)],
    reply: 'Den siste frasen har klang.',
  },
  F1: { edits: [{ type: 'unfade', track: SONG, what: seconds(175, 180) }] },
};
