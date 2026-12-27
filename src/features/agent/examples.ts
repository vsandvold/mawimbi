import { type InstrumentLabel } from '../classification/instrumentLabels';
import { selectConfidentTempo } from '../rhythm/tempo';
import { type Track } from '../tracks/types';
import { nameTrack } from './describeChange';

const MAX_EXAMPLES = 3;

type Example = (track: string) => string;

const EFFECT_EXAMPLE: Example = (track) => `Add a bit of echo to ${track}`;
const PITCH_EXAMPLE: Example = (track) => `Pitch ${track} down two semitones`;
const LEVEL_EXAMPLE: Example = (track) => `Turn ${track} down a bit`;

/** Which tracks an example is about, best first. Without one, any will do. */
const PREFERENCES: [Example, InstrumentLabel[]][] = [
  [EFFECT_EXAMPLE, ['guitar', 'keyboard', 'synth']],
  [PITCH_EXAMPLE, ['vocals', 'strings', 'brass', 'woodwind', 'bass']],
  [LEVEL_EXAMPLE, ['bass', 'drums', 'percussion']],
];

/** Three requests about the project's own tracks. */
export function createExamples(tracks: Track[]): string[] {
  const examples: string[] = [];
  const unused = [...tracks];
  for (const [toText, instruments] of PREFERENCES) {
    const preferred = instruments
      .map((label) => unused.find((track) => track.instrument === label))
      .find((track) => track !== undefined);
    const track = preferred ?? unused[0] ?? tracks[0];
    if (!track) continue;
    if (unused.includes(track)) unused.splice(unused.indexOf(track), 1);
    examples.push(toText(phraseTrack(track, tracks)));
  }

  const timed = tracks.find((track) => selectConfidentTempo(track.tempo));
  if (timed) {
    examples[MAX_EXAMPLES - 1] =
      `What is the tempo of ${phraseTrack(timed, tracks)}?`;
  }
  return examples;
}

function phraseTrack(track: Track, tracks: Track[]): string {
  const name = nameTrack(track, tracks);
  return name === track.fileName ? `“${name}”` : `the ${name.toLowerCase()}`;
}
