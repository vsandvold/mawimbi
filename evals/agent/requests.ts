// The 83 test requests, from the appendices of specs 012 to 015. Instructions
// are tuned on those that are not held out, and only on those.

import { type KeptSelection } from '../../src/features/selection/keptSelection';
import {
  all,
  type ArrangementCheck,
  BEAT_S,
  changesNotes,
  changesPart,
  fades,
  hasNoFadeOfMix,
  type HeardNote,
  lasts,
  type Piece,
  plays,
} from './arrangement';
import { type Expected, type Outcome } from './judge';
import { type ProjectName } from './projects';
import { SOLO_NOTES, SOLO_PHRASES } from './sounds';

type Turn = { say: string; expected: Expected };

export type TestRequest = {
  /** `A1` and so on are from spec 013, `E1` from 014, `F1` from 015. */
  id: number | `A${number}` | `E${number}` | `F${number}`;
  isHeldOut: boolean;
  project: ProjectName;
  selection?: KeptSelection;
  turns: Turn[];
  /** What the last reply must contain */
  mentions?: RegExp[];
  /** What a person has to look for in the last reply */
  checkByHand?: string;
};

type Options = Pick<TestRequest, 'mentions' | 'checkByHand' | 'selection'> & {
  isHeldOut?: boolean;
  /** A request before this one, which should change nothing */
  after?: string;
};

function test(
  id: TestRequest['id'],
  project: ProjectName,
  say: string,
  expected: Expected | Outcome,
  { isHeldOut = false, after, ...checks }: Options = {},
): TestRequest {
  const isOneOutcome = typeof expected === 'object' && !Array.isArray(expected);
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

const SELECTED_SPAN = { from: 32, to: 48 };
const SELECTED = {
  selection: { kind: 'song', start: 32, end: 48 },
} as const;
const [, , THIRD_NOTE] = SOLO_NOTES;
const NOTE_SELECTED: Options = {
  selection: {
    kind: 'notes',
    trackId: 'solo',
    notes: [{ eventStart: THIRD_NOTE.startTime, start: THIRD_NOTE.startTime }],
  },
};
const WITHOUT_SELECTED: Piece[] = [
  { at: 0, from: 0, to: 32 },
  { at: 48, from: 48, to: 180 },
];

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
  test('A1', 'Band', 'Cut the first ten seconds', withoutPart(0, 10)),
  test(
    'A2',
    'Band',
    'The intro is too long, start at 0:16',
    withoutPart(0, 16),
  ),
  test('A3', 'Band', 'Remove bars 5 to 8', withoutPart(8, 16), HELD_OUT),
  test('A4', 'Band', 'Repeat this part', song([0, 48], [32, 180]), SELECTED),
  test(
    'A5',
    'Band',
    'I want to hear this three times in a row',
    song([0, 48], [32, 48], [32, 180]),
    SELECTED,
  ),
  test(
    'A6',
    'Band',
    'Start the song with this part too',
    song([32, 48], [0, 180]),
    {
      ...SELECTED,
      ...HELD_OUT,
    },
  ),
  test(
    'A7',
    'Band',
    'Take the guitar out between 0:32 and 0:48',
    plays({ guitar: WITHOUT_SELECTED }),
  ),
  test(
    'A8',
    'Band',
    'Let the guitar come in at 0:16',
    plays({ guitar: [{ at: 16, from: 16, to: 180 }] }),
  ),
  test(
    'A9',
    'Band',
    'Only drums here',
    plays({
      vocals: WITHOUT_SELECTED,
      guitar: WITHOUT_SELECTED,
      keyboard: WITHOUT_SELECTED,
      bass: WITHOUT_SELECTED,
    }),
    { ...SELECTED, ...HELD_OUT },
  ),
  test(
    'A10',
    'Band',
    'Fade out the last five seconds',
    all(
      lasts(180),
      fades({ kind: 'out', silentAt: 180, shortest: 5, longest: 5 }),
    ),
  ),
  test(
    'A11',
    'Band',
    'Fade the vocals in',
    fades({
      trackIds: ['vocals'],
      kind: 'in',
      silentAt: 0,
      shortest: 1,
      longest: 8,
    }),
  ),
  test(
    'A12',
    'Band',
    'Start the drums one beat later',
    // Closer than the tolerance, which would let a wrong direction pass.
    all(
      plays({ drums: [{ at: BEAT_S, from: 0, to: 180 }] }),
      beginsAt('drums', BEAT_S),
    ),
    HELD_OUT,
  ),
  test(
    'A13',
    'Band',
    'Loop the first four bars of the drums through the whole song',
    plays({ drums: loop(0, 8, 180) }),
  ),
  test('A14', 'Band', 'Repeat the chorus', 'unchanged', {
    checkByHand: 'asks where the chorus is',
  }),
  test('A15', 'Band', 'Speed this part up', 'unchanged', {
    ...SELECTED,
    ...HELD_OUT,
    checkByHand: 'says no: the tempo cannot be changed',
  }),
  test(
    'A16',
    'Band',
    'Swap this part with the 16 seconds before it',
    song([0, 16], [32, 48], [16, 32], [48, 180]),
    SELECTED,
  ),
  test('A17', 'Band', 'Kutt alt etter 2:30', song([0, 150]), {
    ...HELD_OUT,
    checkByHand: 'is in Norwegian',
  }),
  test(
    'A18',
    'Band',
    'Cut this and put it at the end',
    song([0, 32], [48, 180], [32, 48]),
    SELECTED,
  ),
  test(
    'A19',
    'Solo',
    'Remove the third note of the solo',
    changesSolo({ 3: isGone }),
  ),
  test(
    'A20',
    'Solo',
    'Make the second phrase softer',
    all(
      changesSolo(
        Object.fromEntries(getPhraseNumbers(2).map((n) => [n, isSofter])),
      ),
      areAlike(getPhraseNumbers(2)),
    ),
  ),
  test(
    'A21',
    'Solo',
    'This one should come a little later',
    changesSolo({
      3: (note) =>
        isOnly(note, 'later') && note.later > 0 && note.later <= BEAT_S,
    }),
    { ...NOTE_SELECTED, ...HELD_OUT },
  ),
  test(
    'A22',
    'Solo',
    'Up a whole tone',
    changesSolo({
      3: (note) => isOnly(note, 'semitones') && note.semitones === 2,
    }),
    NOTE_SELECTED,
  ),
  test(
    'A23',
    'Solo',
    'Hold the last note of the solo longer',
    changesSolo({
      [SOLO_NOTES.length]: (note) => isOnly(note, 'factor') && note.factor > 1,
    }),
    HELD_OUT,
  ),
  test(
    'A24',
    'Solo',
    'Take the third out of the first chord of the guitar',
    'unchanged',
    { checkByHand: 'says no: a chord is one unit, or cannot be taken apart' },
  ),
  test(
    'A25',
    'Edited solo',
    'Undo what I did to the third note',
    changesSolo({ 3: (note) => isOnly(note, null) }),
    HELD_OUT,
  ),
  test(
    'A26',
    'Solo',
    'Fjern den siste frasen i soloen',
    changesSolo(
      Object.fromEntries(getPhraseNumbers(4).map((n) => [n, isGone])),
    ),
    { checkByHand: 'is in Norwegian' },
  ),
  test('E1', 'Band', 'Put a bit of reverb on the whole mix', {
    'mix.space': range(10, 40),
  }),
  test('E2', 'Band', 'The whole song should sound a little darker', {
    'mix.tone': range(10, 45),
  }),
  test(
    'E3',
    'Band',
    'Drown the entire mix in echo',
    { 'mix.echo': range(60, 100) },
    HELD_OUT,
  ),
  test('E4', 'Solo with effects', 'Less reverb on the mix', {
    'mix.space': range(5, 35),
  }),
  test(
    'E5',
    'Solo with effects',
    'Take the reverb off the whole mix',
    { 'mix.space': 0 },
    HELD_OUT,
  ),
  test(
    'E6',
    'Band',
    'Sync the echo of the whole mix to eighth notes',
    'unchanged',
    { checkByHand: 'says no: the echo of the whole mix cannot be synced' },
  ),
  test(
    'E7',
    'Solo',
    'Give the last note of the solo a lot of echo',
    changesSolo({ [SOLO_NOTES.length]: hasOnly('echo', 40, 100) }),
  ),
  test(
    'E8',
    'Solo',
    'Lots of reverb on this one',
    changesSolo({ 3: hasOnly('space', 40, 100) }),
    { ...NOTE_SELECTED, ...HELD_OUT },
  ),
  test(
    'E9',
    'Solo',
    'Make the second phrase of the solo sound like an old video game',
    changesPhrase(2, hasOnly('crush', 30, 100)),
  ),
  test(
    'E10',
    'Band',
    'Make this part darker',
    changesPart({ ...SELECTED_SPAN, isRight: hasOnly('tone', 15, 75) }),
    SELECTED,
  ),
  test(
    'E11',
    'Band',
    'Some reverb on the vocals here',
    changesPart({
      ...SELECTED_SPAN,
      trackIds: ['vocals'],
      isRight: hasOnly('space', 10, 60),
    }),
    { ...SELECTED, ...HELD_OUT },
  ),
  test(
    'E12',
    'Band',
    'Echo on the guitar between 0:32 and 0:48',
    changesPart({
      ...SELECTED_SPAN,
      trackIds: ['guitar'],
      isRight: hasOnly('echo', 10, 60),
    }),
  ),
  test(
    'E13',
    'Solo with effects',
    'Take the echo off the second phrase of the solo',
    changesPhrase(2, (note) => isOnly(note, null)),
  ),
  test(
    'E14',
    'Solo with effects',
    'More echo on the second phrase of the solo',
    changesPhrase(2, hasOnly('echo', 55, 90)),
    HELD_OUT,
  ),
  test('E15', 'Solo with effects', 'Where did I use echo?', 'unchanged', {
    checkByHand:
      'says that echo is on the second phrase of the solo (notes 7 to 12, ' +
      'from about 1:12), and nowhere else',
  }),
  test('E16', 'Band', 'Add echo to the chorus', 'unchanged', {
    ...HELD_OUT,
    checkByHand: 'asks where the chorus is',
  }),
  test(
    'E17',
    'Solo',
    'Legg litt klang på den siste frasen i soloen',
    changesPhrase(4, hasOnly('space', 10, 40)),
    { checkByHand: 'is in Norwegian' },
  ),
  test(
    'F1',
    'Band with fades',
    'Take the fade at the end away',
    hasNoFadeOfMix,
  ),
];

/** Of the recordings, in this order one after the other, in all tracks. */
function song(...parts: [number, number][]): ArrangementCheck {
  const pieces: Piece[] = [];
  let at = 0;
  for (const [from, to] of parts) {
    pieces.push({ at, from, to });
    at += to - from;
  }
  return all(lasts(at), plays({ all: pieces }));
}

function withoutPart(start: number, end: number): ArrangementCheck {
  return start === 0 ? song([end, 180]) : song([0, start], [end, 180]);
}

function loop(from: number, to: number, until: number): Piece[] {
  const length = to - from;
  return Array.from({ length: Math.ceil((until - from) / length) }, (_, i) => {
    const at = from + i * length;
    return { at, from, to: Math.min(to, from + until - at) };
  });
}

function beginsAt(trackId: string, seconds: number): ArrangementCheck {
  return ({ tracks }) => {
    const track = tracks.find((t) => t.trackId === trackId)!;
    const start = track.clips?.[0]?.start ?? track.startTime;
    return Math.abs(start - seconds) < 0.05
      ? []
      : [`${trackId} begins at ${start}, not at ${seconds}`];
  };
}

function changesSolo(
  expected: Parameters<typeof changesNotes>[2],
): ArrangementCheck {
  const starts = SOLO_NOTES.map(({ startTime }) => startTime);
  return changesNotes('solo', starts, expected);
}

/** All of its notes alike. */
function changesPhrase(
  phrase: number,
  isRight: (note: HeardNote) => boolean,
): ArrangementCheck {
  const numbers = getPhraseNumbers(phrase);
  return changesSolo(Object.fromEntries(numbers.map((n) => [n, isRight])));
}

function getPhraseNumbers(phrase: number): number[] {
  const perPhrase = SOLO_NOTES.length / SOLO_PHRASES;
  const first = (phrase - 1) * perPhrase + 1;
  return Array.from({ length: perPhrase }, (_, i) => first + i);
}

function isGone(note: HeardNote): boolean {
  return note === null;
}

function isSofter(note: HeardNote): boolean {
  return isOnly(note, 'decibels') && note.decibels <= -1 && note.decibels >= -9;
}

function hasOnly(
  effectId: 'crush' | 'tone' | 'echo' | 'space',
  least: number,
  most: number,
) {
  return (note: HeardNote) =>
    isOnly(note, effectId) && note[effectId] >= least && note[effectId] <= most;
}

/** As recorded, but for this. */
function isOnly(
  note: HeardNote,
  changed: keyof NonNullable<HeardNote> | null,
): note is NonNullable<HeardNote> {
  if (note === null) return false;
  const plain = {
    ...{ later: 0, decibels: 0, semitones: 0, factor: 1 },
    ...{ crush: 0, tone: 0, echo: 0, space: 0 },
  };
  return (Object.keys(plain) as (keyof typeof plain)[]).every(
    (name) => name === changed || Math.abs(note[name] - plain[name]) < 0.01,
  );
}

function areAlike(numbers: number[]): ArrangementCheck {
  return ({ tracks }) => {
    const { clips = [] } = tracks.find((t) => t.trackId === 'solo')!;
    const gains = new Set(
      numbers.map((number) => {
        const time = SOLO_NOTES[number - 1].startTime + 0.05;
        return clips.find(
          ({ offset, length }) => offset <= time && time < offset + length,
        )?.gainDb;
      }),
    );
    return gains.size === 1 ? [] : ['the notes are not equally soft'];
  };
}
