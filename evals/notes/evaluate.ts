import { getEvents, getEventUnit } from '../../src/features/notes/getEvents';
import { type TrackAnalysis } from '../../src/features/analysis/TrackAnalysisCache';
import { type Track } from '../../src/features/tracks/types';
import { type Heard } from './hearRecordings';
import { MATERIALS, type Material, type Recording } from './recordings';
import { meanScore, scoreBeginnings, scoreNotes, type Score } from './score';

export type MaterialResult = {
  material: Material;
  count: number;
  /** `null` where a chord or a hit is one unit */
  notes: Score | null;
  beginnings: Score;
  /** Files whose unit is wrong if no instrument is known. */
  wrongUnits: string[];
};

/** The least that is good enough, as F. */
export type Limits = Partial<
  Record<Material, { notes?: number; beginnings: number }>
>;

export function evaluate(
  recordings: Recording[],
  heard: Heard[],
): MaterialResult[] {
  return (Object.keys(MATERIALS) as Material[]).flatMap((material) => {
    const own = [...recordings.entries()].filter(
      ([, recording]) => recording.material === material,
    );
    if (own.length === 0) return [];
    const { instrument, unit } = MATERIALS[material];

    const scores = own.map(([i, { notes }]) => {
      const events = getEvents(
        createTrack({ instrument }),
        analysis(heard[i]),
      )!;
      const found = events.flatMap(({ start, end, pitches }) =>
        pitches.map((midi) => ({ start, end, midi })),
      );
      return {
        notes: scoreNotes(notes, found),
        beginnings: scoreBeginnings(
          notes,
          events.map(({ start }) => start),
        ),
      };
    });
    const hasWrongUnit = ([i]: [number, Recording]) =>
      getEventUnit(createTrack({}), analysis(heard[i])) !== unit;

    return {
      material,
      count: own.length,
      notes: unit === 'note' ? meanScore(scores.map((s) => s.notes)) : null,
      beginnings: meanScore(scores.map((s) => s.beginnings)),
      wrongUnits: own.filter(hasWrongUnit).map(([, { file }]) => file),
    };
  });
}

/** What is below its limit, in words. */
export function findShortcomings(
  results: MaterialResult[],
  limits: Limits,
): string[] {
  return results.flatMap(({ material, notes, beginnings }) => {
    const limit = limits[material];
    if (!limit) return [];
    return [
      { name: 'notes', f: notes?.f, least: limit.notes },
      { name: 'beginnings', f: beginnings.f, least: limit.beginnings },
    ]
      .filter(({ f, least }) => least !== undefined && !(f! >= least))
      .map(({ name, f, least }) => `${material}, ${name}: ${f} < ${least}`);
  });
}

/** A detector that misses every fourth sound, to see that it is noticed. */
export function makeWorse({ melody, rhythm }: Heard): Heard {
  const missSome = <T>(all: T[]) => all.filter((_, i) => i % 4 !== 0);
  return {
    melody: {
      ...melody,
      notes: missSome(melody.notes),
      strictNotes: melody.strictNotes && missSome(melody.strictNotes),
    },
    rhythm: { ...rhythm, onsets: missSome(rhythm.onsets) },
  };
}

export function formatResults(results: MaterialResult[]): string {
  const format = (score: Score | null) =>
    score
      ? [score.precision, score.recall, score.f]
          .map((value) => value.toFixed(3))
          .join('  ')
      : '-'.padEnd(19);
  return [
    '                 Notes                  Beginnings',
    '                 right  found  F        right  found  F        Wrong unit',
    ...results.map(
      ({ material, count, notes, beginnings, wrongUnits }) =>
        `${material.padEnd(8)}${String(count).padStart(4)}     ` +
        `${format(notes)}    ${format(beginnings)}    ${wrongUnits.length}`,
    ),
  ].join('\n');
}

function createTrack(settings: Partial<Track>): Track {
  return {
    trackId: 'recording',
    color: { r: 0, g: 0, b: 0 },
    fileName: '',
    index: 0,
    startTime: 0,
    ...settings,
  };
}

function analysis(heard: Heard): TrackAnalysis {
  return heard as unknown as TrackAnalysis;
}
