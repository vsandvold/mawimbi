// The project file: a ZIP file with `project.json` and the sound of each track
// as it was uploaded (spec 012, decision 7). Any ZIP program can get the sound
// out of it. What was found out about the sound is in there as well, so that
// it need not be found again.

import type { FileEntry } from '@zip.js/zip.js';
import { cleanFileName } from '../../shared/saveFile';
import { type TrackId } from '../tracks/types';
import {
  formatContent,
  parseContent,
  ProjectFileError,
  type FileTrack,
} from './projectFileContent';
import { type ProjectState } from './projectPageReducer';
import {
  type Findings,
  type StoredProject,
  type TrackToAdd,
} from '../storage/ProjectStorageService';
import { formatFindings, parseFindings } from './findingsFile';

export const PROJECT_FILE_EXTENSION = 'mawimbi';
/** Not that of a ZIP file, which some browsers would rename or unpack. */
const FILE_TYPE = 'application/octet-stream';
const CONTENT_NAME = 'project.json';
const AUDIO_FOLDER = 'audio';
const ANALYSIS_FOLDER = 'analysis';
/** Sound hardly gets smaller. */
const NO_COMPRESSION = 0;
/** What was found out does, to about half. */
const SOME_COMPRESSION = 5;
/** A thousand times what a project needs. */
const MAX_CONTENT_BYTES = 10_000_000;
/** Hours of sound. */
const MAX_FINDINGS_BYTES = 100_000_000;
/** What a ZIP file begins with. */
const ZIP_MAGIC = 'PK\u0003\u0004';

export type WrittenProjectFile = {
  file: Blob;
  /** File names of the tracks that are left out, as they have no sound. */
  missing: string[];
};

export type OpenedProjectFile = {
  /** With new ids, so that it is never one that is there already. */
  project: StoredProject;
  loadTrack: (trackId: TrackId) => Promise<TrackToAdd>;
};

export async function writeProjectFile(
  { title, nextColorId, nextIndex, tracks, ...mix }: ProjectState,
  loadAudio: (trackId: TrackId) => Promise<ArrayBuffer | null>,
  loadFindings: (trackId: TrackId) => Promise<Findings>,
): Promise<WrittenProjectFile> {
  const zip = await loadZip();
  const output = new zip.BlobWriter(FILE_TYPE);
  const writer = new zip.ZipWriter(output, { level: NO_COMPRESSION });

  const fileTracks: FileTrack[] = [];
  const missing: string[] = [];
  for (const { trackId, ...settings } of tracks) {
    const data = await loadAudio(trackId);
    if (!data) {
      missing.push(settings.fileName);
      continue;
    }
    const position = fileTracks.length + 1;
    const audio = `${AUDIO_FOLDER}/${position} ${nameAudio(settings.fileName, data)}`;
    await writer.add(audio, new zip.Uint8ArrayReader(new Uint8Array(data)));
    const analysis = `${ANALYSIS_FOLDER}/${position}`;
    const { text, picture } = formatFindings(await loadFindings(trackId));
    const options = { level: SOME_COMPRESSION };
    await writer.add(toTextName(analysis), new zip.TextReader(text), options);
    if (picture) {
      const reader = new zip.Uint8ArrayReader(picture);
      await writer.add(toPictureName(analysis), reader, options);
    }
    fileTracks.push({ ...settings, audio, analysis });
  }

  const content = formatContent({
    title,
    nextColorId,
    nextIndex,
    tracks: fileTracks,
    mixEffects: mix.mixEffects,
    mixCurves: mix.mixCurves,
  });
  // A copy that cannot be opened is worse than none.
  parseContent(content);
  await writer.add(CONTENT_NAME, new zip.TextReader(content));
  await writer.close();
  return { file: await output.getData(), missing };
}

/** Throws a `ProjectFileError` unless everything but the sound is in order. */
export async function openProjectFile(file: Blob): Promise<OpenedProjectFile> {
  const zip = await loadZip();
  const entries = await readEntries(zip, file);

  const contentEntry = entries.get(CONTENT_NAME);
  if (!contentEntry) throw foreign();
  if (contentEntry.uncompressedSize > MAX_CONTENT_BYTES) throw damaged();
  const { tracks: fileTracks, ...settings } = parseContent(
    new TextDecoder().decode(await readEntry(zip, contentEntry)),
  );

  const audioEntries = new Map<TrackId, FileEntry>();
  const analyses = new Map<TrackId, string>();
  const tracks = fileTracks.map(({ audio, analysis, ...track }) => {
    const entry = entries.get(audio);
    if (!entry) {
      throw new ProjectFileError(
        `This file is incomplete: the sound of ${track.fileName} is missing.`,
      );
    }
    const trackId = crypto.randomUUID();
    audioEntries.set(trackId, entry);
    if (analysis) analyses.set(trackId, analysis);
    return { ...track, trackId };
  });

  const now = Date.now();
  return {
    project: {
      ...settings,
      id: crypto.randomUUID(),
      tracks,
      createdAt: now,
      updatedAt: now,
    },
    loadTrack: async (trackId) => ({
      audio: await readEntry(zip, audioEntries.get(trackId)!),
      findings: await readFindings(zip, entries, analyses.get(trackId)),
    }),
  };
}

/** Whatever is wrong with them, the project opens. It only takes longer. */
async function readFindings(
  zip: Zip,
  entries: Map<string, FileEntry>,
  analysis: string | undefined,
): Promise<Findings> {
  // Files from before 2026-12-31 have none.
  if (!analysis) return {};
  const read = async (name: string) => {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.uncompressedSize > MAX_FINDINGS_BYTES) throw damaged();
    return readEntry(zip, entry);
  };
  try {
    const text = await read(toTextName(analysis));
    if (!text) throw damaged();
    return parseFindings(
      new TextDecoder().decode(text),
      await read(toPictureName(analysis)),
    );
  } catch (error) {
    console.warn('[project file] Could not read an analysis', error);
    return {};
  }
}

function toTextName(analysis: string): string {
  return `${analysis}.json`;
}

function toPictureName(analysis: string): string {
  return `${analysis} picture.f32`;
}

type Zip = typeof import('@zip.js/zip.js');

async function loadZip(): Promise<Zip> {
  const zip = await import('@zip.js/zip.js/lib/zip-core-native.js');
  // There is nothing to compress that would be worth a worker.
  zip.configure({ useWebWorkers: false });
  return zip;
}

async function readEntries(
  zip: Zip,
  file: Blob,
): Promise<Map<string, FileEntry>> {
  try {
    // No name is used as a path, so any will do.
    const reader = new zip.ZipReader(new zip.BlobReader(file), {
      filenameValidation: 'tolerant',
    });
    const entries = await reader.getEntries();
    return new Map(
      entries.flatMap((entry) =>
        entry.directory ? [] : [[entry.filename, entry]],
      ),
    );
  } catch (error) {
    console.warn('[project file] Could not read the list of files', error);
    // The list is at the end, so it is missing from a file that was cut off.
    const start = await file.slice(0, ZIP_MAGIC.length).text();
    throw start === ZIP_MAGIC ? damaged() : foreign();
  }
}

async function readEntry(zip: Zip, entry: FileEntry): Promise<ArrayBuffer> {
  try {
    const writer = new zip.Uint8ArrayWriter();
    const data = await entry.getData(writer, { checkCrc32: true });
    // Only what belongs to the entry, should the memory behind it be larger.
    return data.byteLength === data.buffer.byteLength
      ? data.buffer
      : data.slice().buffer;
  } catch (error) {
    console.warn(`[project file] Could not read ${entry.filename}`, error);
    throw damaged();
  }
}

/** Recordings, and sound that comes from memory, have no ending that fits. */
function nameAudio(fileName: string, data: ArrayBuffer): string {
  const name = cleanFileName(fileName);
  const isNamedWav = name.toLowerCase().endsWith('.wav');
  return isWav(data) && !isNamedWav ? `${name}.wav` : name;
}

function isWav(data: ArrayBuffer): boolean {
  const start = String.fromCharCode(...new Uint8Array(data.slice(0, 12)));
  return start.startsWith('RIFF') && start.endsWith('WAVE');
}

function damaged(): ProjectFileError {
  return new ProjectFileError('This file is damaged.');
}

function foreign(): ProjectFileError {
  return new ProjectFileError('This is not a Mawimbi project file.');
}
