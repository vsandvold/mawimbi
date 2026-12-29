import { describe, expect, it } from 'vitest';
import { type InstrumentLabel } from '../../classification/instrumentLabels';
import { type Clip } from '../../tracks/clips';
import { type Track } from '../../tracks/types';
import { describeChange, describeChanges, nameTrack } from '../describeChange';
import { createExamples } from '../examples';
import { type ProjectChange } from '../projectChanges';
import { createProject } from './testProject';

const createTrack = (fileName: string, instrument?: InstrumentLabel) =>
  ({
    trackId: fileName,
    fileName,
    instrument,
    color: { r: 1, g: 2, b: 3 },
  }) as Track;

const GUITAR = createTrack('take 3.wav', 'guitar');
const VOCALS = createTrack('me.wav', 'vocals');

describe('describeChange', () => {
  const state = { ...createProject().getState(), tracks: [GUITAR, VOCALS] };
  const describeOf = (change: Partial<ProjectChange>) => {
    const full = { trackId: 'take 3.wav', setting: '', from: 0, to: 0 };
    const { name, values } = describeChange({ ...full, ...change }, state);
    return `${name} ${values}`.trim();
  };

  it.each<[Partial<ProjectChange>, string]>([
    [{ setting: 'echo', from: 0, to: 25 }, 'Guitar · Echo 0 → 25'],
    [{ setting: 'volume', from: 60.4, to: 51.7 }, 'Guitar · Volume 60 → 52'],
    [{ setting: 'semitones', from: 1, to: -2 }, 'Guitar · Pitch +1 → −2'],
    [{ setting: 'mute', from: false, to: true }, 'Guitar · Mute off → on'],
    [
      { setting: 'echoSync', from: null, to: 'eighth' },
      'Guitar · Echo sync off → eighth notes',
    ],
    [
      { trackId: undefined, setting: 'title', from: 'A', to: 'B' },
      'Title A → B',
    ],
    [
      { trackId: undefined, setting: 'order', from: 'x,y', to: 'y,x' },
      'New track order',
    ],
    [
      { trackId: undefined, setting: 'space', from: 0, to: 30 },
      'Whole mix · Space 0 → 30',
    ],
  ])('describes %o', (change, expected) => {
    expect(describeOf(change)).toBe(expected);
  });

  it('names tracks by file when the instrument does not tell them apart', () => {
    const other = createTrack('right.wav', 'guitar');
    const unknown = createTrack('noise.wav', 'unknown');

    expect(nameTrack(GUITAR, [GUITAR, VOCALS])).toBe('Guitar');
    expect(nameTrack(GUITAR, [GUITAR, other])).toBe('take 3.wav');
    expect(nameTrack(unknown, [unknown])).toBe('noise.wav');
  });
});

describe('describeChanges', () => {
  const state = createProject().getState();
  const whole = { id: 'a', start: 0, offset: 0, length: 180 };
  const change = (trackId: string, to: Clip[]): ProjectChange => ({
    trackId,
    setting: 'clips',
    from: null,
    to,
  });
  const describeAll = (...changes: ProjectChange[]) =>
    describeChanges(changes, state).map(({ name, values }) =>
      `${name} ${values}`.trim(),
    );
  const shorter = [{ ...whole, offset: 16, length: 164 }];

  it.each<[string, Clip[]]>([
    ['Cut 3:00 → 2:44', shorter],
    ['Cut 3:00 → 0:00', []],
    ['Notes removed', [{ ...whole, length: 179.5 }]],
    ['Moved', [{ ...whole, start: 0.5 }]],
    ['Longer 3:00 → 3:16', [whole, { ...whole, start: 180, length: 16 }]],
    ['Fade', [{ ...whole, fadeOut: 5 }]],
    [
      'Volume of notes, Pitch of notes',
      [{ ...whole, gainDb: -3, semitones: 1 }],
    ],
    ['Length of notes', [{ ...whole, stretch: 0.9 }]],
    ['Echo on a part', [{ ...whole, echo: 30 }]],
  ])('says %s', (expected, clips) => {
    expect(describeAll(change('guitar', clips))).toEqual([
      `guitar.wav · ${expected}`,
    ]);
  });

  it('makes one line of what all tracks have in common', () => {
    const [guitar, drums] = [
      change('guitar', shorter),
      change('drums', shorter),
    ];
    expect(describeAll(guitar, drums)).toEqual([
      'All tracks · Cut 3:00 → 2:44',
    ]);
    expect(describeAll(guitar, change('drums', []))).toHaveLength(2);
  });
});

describe('createExamples', () => {
  it("makes requests about the project's own tracks", () => {
    const drums = {
      ...createTrack('beat.wav', 'drums'),
      tempo: { bpm: 120, confidence: 4 },
    };

    expect(createExamples([drums, VOCALS, GUITAR])).toEqual([
      'Add a bit of echo to the guitar',
      'Pitch the vocals down two semitones',
      'What is the tempo of the drums?',
    ]);
  });

  it('uses file names while the instruments are not known', () => {
    expect(createExamples([createTrack('one.wav')])).toEqual([
      'Add a bit of echo to “one.wav”',
      'Pitch “one.wav” down two semitones',
      'Turn “one.wav” down a bit',
    ]);
  });
});
