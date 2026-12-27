// Gets the recordings that are not in the repository into `downloads/`, about
// 270 MB. The IDMT ones may be measured but not passed on. See README.md.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import {
  configure,
  HttpRangeReader,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
  type FileEntry,
} from '@zip.js/zip.js';
// `import type`, so that Node does not look for the file and what it imports.
import type { Material, WrittenNote } from './recordings';

const FOLDER = path.join(import.meta.dirname, 'downloads');
const ZENODO = 'https://zenodo.org/api/records';
const VOCADITO = `${ZENODO}/5578807/files/vocadito.zip/content`;
const GUITAR_NOTES = `${ZENODO}/3371780/files/annotation.zip/content`;
const GUITAR_SOUND = `${ZENODO}/3371780/files/audio_mono-mic.zip/content`;
const BASS = `${ZENODO}/7544099/files/IDMT-SMT-BASS-SINGLE-TRACKS.zip/content`;
const DRUMS = `${ZENODO}/7544164/files/IDMT-SMT-DRUMS-V2.zip/content`;

/** Zenodo refuses programs that do not say what they are. */
const HEADERS: [string, string][] = [['User-Agent', 'notes-evaluation/1.0']];

const ATTEMPTS = 5;
const PAUSE_MS = 3000;

/** These are in `recordings/`. */
const VOCADITO_IN_REPOSITORY = [1, 5, 8, 12, 17, 22, 28, 34];
const VOCADITO_COUNT = 40;
/** Two for each of the six players, other pieces than in `recordings/`. */
const GUITAR_PIECES = [
  '00_BN3-119-G',
  '00_Rock1-130-A',
  '01_SS3-84-Bb',
  '01_SS2-107-Ab',
  '02_SS1-100-C#',
  '02_BN2-131-B',
  '03_Funk2-119-G',
  '03_BN3-119-G',
  '04_Jazz2-187-F#',
  '04_SS1-68-E',
  '05_Jazz2-187-F#',
  '05_Jazz3-137-Eb',
];
const BASS_COUNT = 17;
const DRUM_LOOPS = [
  'RealDrum01_00',
  'RealDrum01_04',
  'RealDrum01_08',
  'RealDrum01_12',
  'RealDrum01_13',
  'TechnoDrum01_03',
  'TechnoDrum01_05',
  'WaveDrum02_03',
  'WaveDrum02_11',
  'WaveDrum02_39',
  'WaveDrum02_46',
  'WaveDrum02_51',
];

// Each chunk is a request, and the usual 64 KB make hundreds.
configure({ chunkSize: 8 * 1024 * 1024 });

const recordings: Record<string, { material: Material; notes: WrittenNote[] }> =
  {};

mkdirSync(FOLDER, { recursive: true });
await Promise.all([getVocals(), getGuitars(), getBass(), getDrums()]);
writeFileSync(
  path.join(FOLDER, 'notes.json'),
  JSON.stringify(recordings, null, 1),
);
console.log(`${Object.keys(recordings).length} recordings are in ${FOLDER}`);

async function getVocals() {
  const zip = await openZip(VOCADITO);
  for (let i = 1; i <= VOCADITO_COUNT; i++) {
    if (VOCADITO_IN_REPOSITORY.includes(i)) continue;
    const text = await zip.readText(
      `Annotations/Notes/vocadito_${i}_notesA1.csv`,
    );
    const notes = text
      .trim()
      .split('\n')
      .map((line): WrittenNote => {
        const [start, hz, length] = line.split(',').map(Number);
        return [start, start + length, toMidi(hz)];
      });
    await zip.save(`Audio/vocadito_${i}.wav`, `vocadito_${i}`);
    recordings[`vocadito_${i}`] = { material: 'vocals', notes };
  }
}

/** The part of GuitarSet's format that is needed here. */
type Jams = {
  annotations: {
    namespace: string;
    data: { time: number; duration: number; value: number }[];
  }[];
};

async function getGuitars() {
  const annotations = await openZip(GUITAR_NOTES);
  const sound = await openZip(GUITAR_SOUND);
  for (const piece of GUITAR_PIECES) {
    for (const [part, material] of [
      ['solo', 'solo'],
      ['comp', 'chords'],
    ] as const) {
      const name = `${piece}_${part}`;
      const text = await annotations.readText(`${name}.jams`);
      const { annotations: all } = JSON.parse(text) as Jams;
      const notes = all
        .filter(({ namespace }) => namespace === 'note_midi')
        .flatMap(({ data }) => data)
        .map(({ time, duration, value }): WrittenNote => [
          time,
          time + duration,
          value,
        ]);
      // Vite does not find files with a # in their name.
      const saveAs = name.replace('#', 's');
      await sound.save(`${name}_mic.wav`, saveAs);
      recordings[saveAs] = { material, notes };
    }
  }
}

async function getBass() {
  const zip = await openZip(BASS);
  for (let i = 1; i <= BASS_COUNT; i++) {
    const number = String(i).padStart(3, '0');
    const notes = readEvents(await zip.readText(`annotation/${number}.xml`));
    await zip.save(`audio/${number}.wav`, `bass_${number}`);
    recordings[`bass_${number}`] = { material: 'bass', notes };
  }
}

async function getDrums() {
  const zip = await openZip(DRUMS);
  for (const loop of DRUM_LOOPS) {
    const text = await zip.readText(`annotation_xml/${loop}#MIX.xml`);
    await zip.save(`audio/${loop}#MIX.wav`, loop);
    recordings[loop] = { material: 'drums', notes: readEvents(text) };
  }
}

/** Reads only the files that are asked for, not the whole archive. */
async function openZip(url: string) {
  const reader = new ZipReader(new HttpRangeReader(url, { headers: HEADERS }));
  const entries = await retry(() => reader.getEntries());
  const find = (name: string): FileEntry => {
    const entry = entries.find(({ filename }) => filename === name);
    if (!entry || entry.directory) throw new Error(`No ${name} in ${url}`);
    return entry;
  };
  return {
    readText: (name: string) =>
      retry(() => find(name).getData(new TextWriter())),
    async save(name: string, saveAs: string) {
      const file = path.join(FOLDER, `${saveAs}.wav`);
      if (existsSync(file)) return;
      const bytes = await retry(() =>
        find(name).getData(new Uint8ArrayWriter()),
      );
      writeFileSync(file, bytes);
      console.log(saveAs);
    },
  };
}

/** Zenodo sometimes takes too long to answer. */
async function retry<T>(load: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await setTimeout(attempt * PAUSE_MS);
    }
  }
}

function readEvents(xml: string): WrittenNote[] {
  const read = (event: string, tag: string) =>
    Number(new RegExp(`<${tag}>([^<]*)<`).exec(event)![1]);
  return xml
    .split('<event>')
    .slice(1)
    .map((event): WrittenNote => [
      read(event, 'onsetSec'),
      read(event, 'offsetSec'),
      read(event, 'pitch'),
    ]);
}

function toMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}
