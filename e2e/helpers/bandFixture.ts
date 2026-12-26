/**
 * Three bars for voice, plucks, chords, bass and drums: the parts of the
 * prototype's demo loop, on which spec 010 measured that ribbons do not
 * scroll. A solo part cannot repeat that measurement. When it fades, its light
 * changes in proportion to its own taper, and the formula takes a fade along
 * a taper for a slide.
 */
import type { WavSegment } from './makeWavFixture';

const BEAT_S = 0.6;
export const BAND_BARS = 3;
export const BAND_SECONDS = BAND_BARS * 4 * BEAT_S;

const CHORDS = [
  [57, 60, 64, 67],
  [53, 57, 60, 64],
  [48, 55, 60, 64],
];
const ROOTS = [33, 29, 36];
/** Length in beats and MIDI note, or null for a rest. */
const MELODY: [number, number | null][] = [
  [0.75, 64],
  [0.75, 69],
  [2.3, 72],
  [0.2, null],
  [1, 77],
  [1, 76],
  [1.8, 72],
  [0.2, null],
  [2.5, 79],
  [0.5, 76],
  [0.8, 72],
  [0.2, null],
];
const ARPEGGIO = [0, 1, 2, 3, 2, 1, 2];
/** Beats between hits: kick, snare, kick, snare. */
const HITS = [1, 1.5, 0.5, 1];
const HIT_S = 0.2;

export const BAND: Record<
  'voice' | 'pluck' | 'keys' | 'bass' | 'drums',
  WavSegment[]
> = {
  voice: MELODY.map(([beats, midi]) =>
    midi === null
      ? { kind: 'silence', seconds: beats * BEAT_S }
      : {
          kind: 'note',
          seconds: beats * BEAT_S,
          midis: [midi],
          partials: [1, 0.7, 0.5, 0.3, 0.2, 0.1],
          vibrato: 0.4,
        },
  ),
  pluck: CHORDS.flatMap((chord) =>
    [...ARPEGGIO, null, ...ARPEGGIO, null].map((step): WavSegment =>
      step === null
        ? { kind: 'silence', seconds: BEAT_S / 4 }
        : {
            kind: 'note',
            seconds: BEAT_S / 4,
            midis: [chord[step] + 12],
            partials: [1, 0.57, 0.42, 0.33],
            level: 0.3,
            decay: 0.12,
          },
    ),
  ),
  keys: CHORDS.map((midis) => ({
    kind: 'note',
    seconds: 4 * BEAT_S,
    midis,
    partials: [1, 0.5, 0.18],
    level: 0.4,
    decay: 3,
  })),
  bass: ROOTS.flatMap((root): WavSegment[] =>
    [
      [1.5, 0],
      [1, 0],
      [0.5, 12],
      [1, 7],
    ].map(([beats, up]) => ({
      kind: 'note',
      seconds: beats * BEAT_S,
      midis: [root + up],
      partials: [1, 0.42, 0.25, 0.18],
      decay: 0.8,
    })),
  ),
  drums: ROOTS.flatMap(() =>
    HITS.flatMap((beats): WavSegment[] => [
      { kind: 'burst', seconds: HIT_S },
      { kind: 'silence', seconds: beats * BEAT_S - HIT_S },
    ]),
  ),
};
