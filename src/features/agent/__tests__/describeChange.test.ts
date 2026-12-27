import { describe, expect, it } from 'vitest';
import { type InstrumentLabel } from '../../classification/instrumentLabels';
import { type Track } from '../../tracks/types';
import { describeChange, nameTrack } from '../describeChange';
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
