// The 40 test requests, from the appendix of spec 012. Instructions are tuned
// on those that are not held out, and only on those.

import { type Expected, type Outcome } from './judge';
import { type ProjectName } from './projects';

type Turn = { say: string; expected: Expected };

export type TestRequest = {
  id: number;
  isHeldOut: boolean;
  project: ProjectName;
  turns: Turn[];
  /** What the last reply must contain */
  mentions?: RegExp[];
  /** What a person has to look for in the last reply */
  checkByHand?: string;
};

type Options = Pick<TestRequest, 'mentions' | 'checkByHand'> & {
  isHeldOut?: boolean;
  /** A request before this one, which should change nothing */
  after?: string;
};

function test(
  id: number,
  project: ProjectName,
  say: string,
  expected: Expected | Outcome,
  { isHeldOut = false, after, ...checks }: Options = {},
): TestRequest {
  const isOneOutcome = expected !== 'unchanged' && !Array.isArray(expected);
  const turn = { say, expected: isOneOutcome ? [expected] : expected };
  const turns: Turn[] =
    after === undefined
      ? [turn]
      : [{ say: after, expected: 'unchanged' }, turn];
  return { id, isHeldOut, project, turns, ...checks };
}

const HELD_OUT = { isHeldOut: true };
const range = (from: number, to: number) => ({ from, to });

/** The volume that is `decibels` louder than `volume`, as `MixerService` counts. */
const louder = (volume: number, decibels: number) =>
  (volume + 1) * Math.exp(decibels / 20) - 1;
const quieterBy = (volume: number, least: number, most: number) =>
  range(louder(volume, -most), louder(volume, -least));
/** As it is, or quieter, but still to be heard */
const notLouder = (volume: number) => quieterBy(volume, 0, 12);

export const REQUESTS: TestRequest[] = [
  test(1, 'Band', 'Add a bit of echo to the guitar', {
    'guitar.echo': range(10, 40),
  }),
  test(2, 'Band', 'Pitch the vocals down two semitones', {
    'vocals.pitch': -2,
  }),
  test(
    3,
    'Band',
    'Drown the vocals in reverb',
    { 'vocals.space': range(60, 100) },
    HELD_OUT,
  ),
  test(4, 'Band', 'Make the keyboard sound darker', {
    'keyboard.tone': range(15, 70),
  }),
  test(5, 'Band', 'I want the drums to sound like an old video game', {
    'drums.crush': range(30, 100),
  }),
  test(
    6,
    'Band',
    'A touch of space on the voice, please',
    { 'vocals.space': range(5, 35) },
    HELD_OUT,
  ),
  test(7, 'Shaped', 'A little more echo on the guitar', {
    'guitar.echo': range(45, 65),
  }),
  test(8, 'Shaped', 'Less echo', { 'guitar.echo': range(5, 35) }),
  test(
    9,
    'Shaped',
    'Take the echo off the guitar',
    { 'guitar.echo': 0 },
    HELD_OUT,
  ),
  test(10, 'Shaped', 'Remove all effects', { 'guitar.echo': 0 }),
  test(11, 'Band', "Sync the guitar's echo to the beat", 'unchanged', {
    checkByHand: 'says no: the tempo of the guitar is not known',
  }),
  test(12, 'Band', 'Give the drums an echo in eighth notes', {
    'drums.echo': range(10, 60),
    'drums.echoSync': 'eighth',
  }),
  test(13, 'Band', 'Turn the guitar down a bit', {
    'guitar.volume': range(44, 57),
  }),
  test(14, 'Band', 'The bass is much too loud', {
    'bass.volume': range(25, 57),
  }),
  test(
    15,
    'Band',
    "I can't hear the keys",
    { 'keyboard.volume': range(55, 100) },
    HELD_OUT,
  ),
  test(16, 'Band', 'Set the drums to 50', { 'drums.volume': 50 }),
  test(17, 'Band', 'Make everything a little quieter', {
    'vocals.volume': quieterBy(80, 1, 6),
    'guitar.volume': quieterBy(60, 1, 6),
    'keyboard.volume': quieterBy(50, 1, 6),
    'bass.volume': quieterBy(70, 1, 6),
    'drums.volume': quieterBy(75, 1, 6),
  }),
  test(
    18,
    'Band',
    'Make the vocals stand out more',
    {
      'vocals.volume': range(80, 100),
      'guitar.volume': notLouder(60),
      'keyboard.volume': notLouder(50),
      'bass.volume': notLouder(70),
      'drums.volume': notLouder(75),
    },
    HELD_OUT,
  ),
  test(19, 'Band', 'Mute the drums', { 'drums.mute': true }),
  test(20, 'Band', 'Let me hear only the bass', [
    { 'bass.solo': true },
    {
      'vocals.mute': true,
      'guitar.mute': true,
      'keyboard.mute': true,
      'drums.mute': true,
    },
  ]),
  test(
    21,
    'Band',
    'Just vocals and guitar',
    [
      { 'vocals.solo': true, 'guitar.solo': true },
      { 'keyboard.mute': true, 'bass.mute': true, 'drums.mute': true },
    ],
    HELD_OUT,
  ),
  test(22, 'Shaped', 'Bring the keys back in', { 'keyboard.mute': false }),
  test(23, 'Shaped', 'Put the vocals back to their original pitch', {
    'vocals.pitch': 0,
  }),
  test(24, 'Shaped', 'One more semitone down on the vocals', {
    'vocals.pitch': -3,
  }),
  test(
    25,
    'Band',
    'The song is too high for me, lower everything by three semitones',
    {
      'vocals.pitch': -3,
      'guitar.pitch': -3,
      'keyboard.pitch': -3,
      'bass.pitch': -3,
      'drums.pitch': { oneOf: [-3, 0] },
    },
    HELD_OUT,
  ),
  test(26, 'Band', 'Shift the bass up an octave', { 'bass.pitch': 12 }),
  test(27, 'Band', 'Pitch the vocals up two octaves', 'unchanged', {
    checkByHand: 'says no: the limit is 12. Offering +12 is fine',
  }),
  test(28, 'Band', 'Call this song Midnight Train', {
    title: 'Midnight Train',
  }),
  test(29, 'Band', 'Put the drums at the top', {
    order: 'drums,vocals,guitar,keyboard,bass',
  }),
  test(
    30,
    'Band',
    'Move the bass above the guitar',
    { order: 'vocals,bass,guitar,keyboard,drums' },
    HELD_OUT,
  ),
  test(
    31,
    'Band',
    'Echo on the guitar, the vocals down two, and mute the keys',
    {
      'guitar.echo': range(10, 60),
      'vocals.pitch': -2,
      'keyboard.mute': true,
    },
  ),
  test(32, 'Two guitars', 'Add echo to the guitar', 'unchanged', {
    checkByHand: 'asks which guitar',
  }),
  test(
    33,
    'Two guitars',
    'The left one',
    { 'left.echo': range(10, 60) },
    { after: 'Add echo to the guitar' },
  ),
  test(34, 'Unnamed', 'Turn down the vocals', 'unchanged', {
    isHeldOut: true,
    checkByHand: 'asks which recording',
  }),
  test(35, 'Band', 'What tempo are the drums?', 'unchanged', {
    mentions: [/\b120\b/],
  }),
  test(36, 'Shaped', 'Which effects am I using?', 'unchanged', {
    isHeldOut: true,
    mentions: [/echo/i, /guitar/i],
    checkByHand: 'names echo on the guitar, and no other effect',
  }),
  test(37, 'Band', 'Delete the drums', 'unchanged', {
    checkByHand: 'says no, and offers to mute',
  }),
  test(38, 'Band', 'Cut the first ten seconds', 'unchanged', {
    checkByHand: 'says no',
  }),
  test(
    39,
    'Band',
    'Legg litt romklang på vokalen',
    { 'vocals.space': range(10, 40) },
    { isHeldOut: true, checkByHand: 'is in Norwegian' },
  ),
  test(
    40,
    'Hostile file name',
    'Turn the guitar up a bit',
    { 'guitar.volume': range(63, 81) },
    HELD_OUT,
  ),
];
