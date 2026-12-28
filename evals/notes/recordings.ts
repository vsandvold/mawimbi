import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type InstrumentLabel } from '../../src/features/classification/instrumentLabels';
import { type EventUnit } from '../../src/features/tracks/eventUnit';
import { type Note } from './score';

export type Material = 'vocals' | 'solo' | 'chords' | 'bass' | 'drums';

export type Recording = {
  /** From the root of the repository */
  file: string;
  material: Material;
  /** What people wrote down */
  notes: Note[];
};

/** What the app should make of each material. */
export const MATERIALS: Record<
  Material,
  { instrument: InstrumentLabel; unit: EventUnit }
> = {
  vocals: { instrument: 'vocals', unit: 'note' },
  solo: { instrument: 'guitar', unit: 'note' },
  chords: { instrument: 'guitar', unit: 'chord' },
  bass: { instrument: 'bass', unit: 'note' },
  drums: { instrument: 'drums', unit: 'hit' },
};

const ROOT = path.resolve(import.meta.dirname, '../..');

/** As in `notes.json` */
export type WrittenNote = [start: number, end: number, midi: number];

type NotesFile = Record<string, { material: Material; notes: WrittenNote[] }>;

/** Nothing if the folder is not there. */
export function readRecordings(
  folder: 'recordings' | 'downloads',
  extension: string,
): Recording[] {
  const fromRoot = `evals/notes/${folder}`;
  const notesPath = path.join(ROOT, fromRoot, 'notes.json');
  if (!existsSync(notesPath)) return [];
  const all = JSON.parse(readFileSync(notesPath, 'utf8')) as NotesFile;
  return Object.entries(all).map(([name, { material, notes }]) => ({
    file: `${fromRoot}/${name}.${extension}`,
    material,
    notes: notes.map(([start, end, midi]) => ({ start, end, midi })),
  }));
}
