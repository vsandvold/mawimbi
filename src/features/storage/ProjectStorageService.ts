import { type Curves } from '../tracks/curves';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { type MelodyData } from '../transcription/MelodyExtractor';
import { type PerceptualFeatures } from '../analysis/perceptualFeatures';
import { type EffectAmounts } from '../tracks/EffectsChain';
import { type Track } from '../tracks/types';
import { type TranscriptionSegment } from '../transcription/types';
import { clearRenders, deleteRenders } from './RenderStorage';

const DB_NAME = 'mawimbi';
const DB_VERSION = 1;

// Every IndexedDB store keyed by trackId — the single source of truth for
// "what does a track own." `deleteProject` and `deleteTrackData` both build
// their per-track cleanup from this list instead of each hand-maintaining
// their own (mawimbi#540's IndexedDB orphan audit found these two lists had
// already drifted once: `deleteTrackData`'s single-track path was missing
// `melodies` while `deleteProject` already had it). Exported so a test can
// assert membership directly, not just that today's two call sites happen to
// sweep a given store.
export const TRACK_DATA_STORES = [
  'audioData',
  'melodies',
  'rhythms',
  'percepts',
  'transcriptions',
] as const;

/** Every row that a track owned. */
export type TrackData = Map<(typeof TRACK_DATA_STORES)[number], object>;

export type StoredProject = {
  id: string;
  title: string;
  tracks: Track[];
  mixEffects?: EffectAmounts;
  mixCurves?: Curves;
  nextColorId: number;
  nextIndex: number;
  createdAt: number;
  updatedAt: number;
};

export type MelodyStoreData = MelodyData & { trackId: string };

// Rhythm analysis output for one track (spec 008 milestone 2, #568). `ticks`
// (the tracked beat grid) and `onsets` (every detected attack) are
// track-buffer-relative seconds — 0-based within the track's own audio, never
// offset by the track's position in the project timeline, exactly like
// `MelodyNote` times (kb/domain.md). They live in their own store rather than
// on the track record because a dense 3-minute track's onsets run ~10–25 KB
// of JSON — melody-size bulk, and the project record is loaded for every
// project-list render (spec 008 Decision 1).
//
// `bpm`/`confidence` ride along even though spec 007's #559 plans to put them
// on the track record for display: they're two numbers, and without them a
// restored track would have arrays but no confidence, leaving anchor
// selection (spec 008 Decision 3) unable to judge a track it just loaded.
// When #559 lands, its track-record scalars are the display copy; this stays
// the analysis round-trip.
export type RhythmStoreData = {
  trackId: string;
  bpm: number;
  confidence: number;
  ticks: number[];
  onsets: number[];
};

// What String mode draws from (spec 010, decision 6): about 320 KB for a
// three-minute track. The hash says which effects it was made with, because
// they change what is heard.
export type PerceptsStoreData = {
  trackId: string;
  features: PerceptualFeatures;
  effectsParamsHash: string;
};

export type TranscriptionStoreData = {
  trackId: string;
  language: string;
  segments: TranscriptionSegment[];
  /** `TRANSCRIPTION_VERSION` when it was stored. */
  version?: number;
};

/**
 * Lyrics of any other version are found again. The first had only what is sung
 * in the first 30 s, taken for English.
 */
const TRANSCRIPTION_VERSION = 2;

interface MawimbiDB extends DBSchema {
  projects: {
    key: string;
    value: StoredProject;
    indexes: { 'by-updatedAt': number };
  };
  audioData: {
    key: string;
    value: { trackId: string; data: ArrayBuffer };
  };
  melodies: {
    key: string;
    value: MelodyStoreData;
  };
  rhythms: {
    key: string;
    value: RhythmStoreData;
  };
  percepts: {
    key: string;
    value: PerceptsStoreData;
  };
  transcriptions: {
    key: string;
    value: TranscriptionStoreData;
  };
}

type TrackStore = (typeof TRACK_DATA_STORES)[number];
type FindingStore = Exclude<TrackStore, 'audioData'>;

/**
 * What was found out about the sound of a track, by the store that has it. It
 * can be found again, but that takes minutes. So it goes into project files.
 */
export type Findings = {
  [Store in FindingStore]?: Omit<MawimbiDB[Store]['value'], 'trackId'>;
};

/** What a project that is added brings for each of its tracks. */
export type TrackToAdd = { audio: ArrayBuffer; findings: Findings };

let dbPromise: Promise<IDBPDatabase<MawimbiDB>> | null = null;

function getDB(): Promise<IDBPDatabase<MawimbiDB>> {
  if (!dbPromise) {
    const opening = openDB<MawimbiDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const projectStore = db.createObjectStore('projects', {
          keyPath: 'id',
        });
        projectStore.createIndex('by-updatedAt', 'updatedAt');
        for (const store of TRACK_DATA_STORES) {
          db.createObjectStore(store, { keyPath: 'trackId' });
        }
      },
    });
    dbPromise = opening.catch((error) => {
      // Reset so the next call retries instead of returning this cached rejection
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

export async function saveProject(project: StoredProject): Promise<void> {
  const db = await getDB();
  await withRoom(() => db.put('projects', project));
}

/**
 * What was rendered goes before anything that the user would miss is left out
 * for want of storage.
 */
async function withRoom<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const isFull =
      (error as DOMException | null)?.name === 'QuotaExceededError';
    if (!isFull) throw error;
    const hasMadeRoom = await clearRenders().catch(() => false);
    if (!hasMadeRoom) throw error;
    console.warn('[storage] Full, so what was rendered was deleted');
    return write();
  }
}

/**
 * Adds a project with the sound of its tracks and what is known about it: all
 * of it or, if anything fails, nothing. Holds the sound of one track at a time.
 */
export function addProject(
  project: StoredProject,
  loadTrack: (trackId: string) => Promise<TrackToAdd>,
): Promise<void> {
  return withRoom(() => writeNewProject(project, loadTrack));
}

async function writeNewProject(
  project: StoredProject,
  loadTrack: (trackId: string) => Promise<TrackToAdd>,
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['projects', ...TRACK_DATA_STORES], 'readwrite');
  const projects = tx.objectStore('projects');
  try {
    await projects.add(project);
    for (const { trackId } of project.tracks) {
      const loading = settle(loadTrack(trackId));
      // The browser ends a transaction that has nothing to do, so it is given
      // something until the sound is there.
      while (!loading.outcome) await projects.getKey(project.id);
      const { audio, findings } = loading.outcome();
      await tx.objectStore('audioData').add({ trackId, data: audio });
      for (const [store, found] of Object.entries(findings)) {
        // Each goes to the store that it is named after.
        const row = { trackId, ...found } as never;
        await tx.objectStore(store as FindingStore).add(row);
      }
    }
  } catch (error) {
    // Fails if the browser has done so itself.
    try {
      tx.abort();
    } catch {
      // Nothing was written either way.
    }
    await tx.done.catch(() => {});
    throw error;
  }
  // Storage that is full can also show only now.
  await tx.done;
}

/** Tells without waiting whether `promise` is done, and with what. */
function settle<T>(promise: Promise<T>): { outcome?: () => T } {
  const settled: { outcome?: () => T } = {};
  promise.then(
    (value) => {
      settled.outcome = () => value;
    },
    (error) => {
      settled.outcome = () => {
        throw error;
      };
    },
  );
  return settled;
}

export async function loadProject(id: string): Promise<StoredProject | null> {
  const db = await getDB();
  const project = await db.get('projects', id);
  return project ?? null;
}

export async function listProjects(): Promise<StoredProject[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('projects', 'by-updatedAt');
  return all.reverse();
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB();
  const project = await db.get('projects', id);
  if (project) {
    const trackIds = project.tracks.map((t) => t.trackId);
    const tx = db.transaction(['projects', ...TRACK_DATA_STORES], 'readwrite');
    tx.objectStore('projects').delete(id);
    for (const trackId of trackIds) {
      for (const store of TRACK_DATA_STORES) {
        tx.objectStore(store).delete(trackId);
      }
    }
    await tx.done;
    await forgetRenders(trackIds);
  }
}

// Deletes every store a single track owns — whatever `TRACK_DATA_STORES`
// currently lists — in one transaction. The per-track counterpart to
// `deleteProject`'s cleanup, sharing that one list so the two can't drift
// the way they did before mawimbi#540 (single-track deletion — most commonly
// undoing an upload — was missing `melodies`). Deliberately not enumerating
// the store names here: this comment drifted on the very first store added
// after the invariant it documents (`rhythms`, mawimbi#568).
//
// Returns what it deleted, for `restoreTrackData`.
export async function deleteTrackData(trackId: string): Promise<TrackData> {
  const db = await getDB();
  const tx = db.transaction(TRACK_DATA_STORES, 'readwrite');
  const deleted: TrackData = new Map();
  await Promise.all(
    TRACK_DATA_STORES.map(async (name) => {
      const store = tx.objectStore(name);
      const row = await store.get(trackId);
      if (row) deleted.set(name, row);
      await store.delete(trackId);
    }),
  );
  await tx.done;
  await forgetRenders([trackId]);
  return deleted;
}

/** Not worth failing for: they only take room, until it is needed. */
async function forgetRenders(trackIds: string[]): Promise<void> {
  await deleteRenders(trackIds).catch((error) =>
    console.warn('[storage] Could not delete what was rendered', error),
  );
}

export async function restoreTrackData(data: TrackData): Promise<void> {
  const db = await getDB();
  await withRoom(async () => {
    const tx = db.transaction(TRACK_DATA_STORES, 'readwrite');
    // Each row goes back to the store it was read from.
    for (const [name, row] of data) tx.objectStore(name).put(row as never);
    await tx.done;
  });
}

export async function saveAudioData(
  trackId: string,
  data: ArrayBuffer,
): Promise<void> {
  const db = await getDB();
  await withRoom(() => db.put('audioData', { trackId, data }));
}

export async function loadAudioData(
  trackId: string,
): Promise<ArrayBuffer | null> {
  const db = await getDB();
  const entry = await db.get('audioData', trackId);
  return entry?.data ?? null;
}

export async function deleteAudioData(trackId: string): Promise<void> {
  const db = await getDB();
  await db.delete('audioData', trackId);
}

export async function saveMelodyData(data: MelodyStoreData): Promise<void> {
  const db = await getDB();
  await db.put('melodies', data);
}

export async function loadMelodyData(
  trackId: string,
): Promise<MelodyStoreData | null> {
  const db = await getDB();
  const entry = await db.get('melodies', trackId);
  return entry ?? null;
}

export async function deleteMelodyData(trackId: string): Promise<void> {
  const db = await getDB();
  await db.delete('melodies', trackId);
}

export async function saveRhythmData(data: RhythmStoreData): Promise<void> {
  const db = await getDB();
  await db.put('rhythms', data);
}

export async function loadRhythmData(
  trackId: string,
): Promise<RhythmStoreData | null> {
  const db = await getDB();
  const entry = await db.get('rhythms', trackId);
  return entry ?? null;
}

export async function deleteRhythmData(trackId: string): Promise<void> {
  const db = await getDB();
  await db.delete('rhythms', trackId);
}

export async function savePerceptsData(data: PerceptsStoreData): Promise<void> {
  const db = await getDB();
  await db.put('percepts', data);
}

export async function loadPerceptsData(
  trackId: string,
): Promise<PerceptsStoreData | null> {
  const db = await getDB();
  const entry = await db.get('percepts', trackId);
  return entry ?? null;
}

export async function loadFindings(trackId: string): Promise<Findings> {
  const [percepts, melodies, rhythms, transcriptions] = await Promise.all([
    loadPerceptsData(trackId),
    loadMelodyData(trackId),
    loadRhythmData(trackId),
    loadTranscription(trackId),
  ]);
  const stored = { percepts, melodies, rhythms, transcriptions };
  return Object.fromEntries(
    Object.entries(stored).flatMap(([store, row]) => {
      if (!row) return [];
      const { trackId: id, ...found } = row;
      void id;
      return [[store, found]];
    }),
  );
}

export async function saveTranscription(
  data: TranscriptionStoreData,
): Promise<void> {
  const db = await getDB();
  await db.put('transcriptions', { ...data, version: TRANSCRIPTION_VERSION });
}

export async function loadTranscription(
  trackId: string,
): Promise<TranscriptionStoreData | null> {
  const db = await getDB();
  const entry = await db.get('transcriptions', trackId);
  return entry?.version === TRANSCRIPTION_VERSION ? entry : null;
}

export async function getStorageEstimate(): Promise<StorageEstimate> {
  if (navigator.storage?.estimate) {
    return navigator.storage.estimate();
  }
  return { usage: undefined, quota: undefined };
}

let hasAskedToKeepStorage = false;

/**
 * Asks the browser not to delete the data by itself, once per page load. Call
 * it when there is something to keep: Firefox shows the user a question.
 */
export async function askToKeepStorage(): Promise<void> {
  if (hasAskedToKeepStorage) return;
  hasAskedToKeepStorage = true;
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    console.warn('[storage] Could not ask to keep the data', error);
  }
}

/** Whether the browser agreed to keep the data. Not knowing counts as no. */
export async function isStorageKept(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    return false;
  }
}

export function resetDB(): void {
  dbPromise = null;
  hasAskedToKeepStorage = false;
}
