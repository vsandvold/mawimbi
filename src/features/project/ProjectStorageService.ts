import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { type MelodyNote } from '../transcription/MelodyExtractor';
import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import { type Track } from '../tracks/types';
import { type TranscriptionSegment } from '../transcription/types';

const DB_NAME = 'mawimbi-db';
const DB_VERSION = 5;

// Held the runway's picture of every track, megabytes each. It is emptied but
// not removed: that takes a new version, which an older build could not open,
// and which waits for ever while another tab holds the old one (mawimbi#593).
// The next version that is needed anyway can delete it.
const RETIRED_STORE = 'spectrograms';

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
  nextColorId: number;
  nextIndex: number;
  createdAt: number;
  updatedAt: number;
};

export type MelodyStoreData = {
  trackId: string;
  notes: MelodyNote[];
  timeResolution: number;
};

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
};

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
  /** Empty. See `RETIRED_STORE`. */
  spectrograms: { key: string; value: never };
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

let dbPromise: Promise<IDBPDatabase<MawimbiDB>> | null = null;

function getDB(): Promise<IDBPDatabase<MawimbiDB>> {
  if (!dbPromise) {
    const opening = openDB<MawimbiDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const projectStore = db.createObjectStore('projects', {
            keyPath: 'id',
          });
          projectStore.createIndex('by-updatedAt', 'updatedAt');

          db.createObjectStore('audioData', { keyPath: 'trackId' });
          db.createObjectStore(RETIRED_STORE, { keyPath: 'trackId' });
        }
        if (oldVersion < 2) {
          db.createObjectStore('melodies', { keyPath: 'trackId' });
        }
        if (oldVersion < 3) {
          db.createObjectStore('transcriptions', { keyPath: 'trackId' });
        }
        if (oldVersion < 4) {
          db.createObjectStore('rhythms', { keyPath: 'trackId' });
        }
        if (oldVersion < 5) {
          db.createObjectStore('percepts', { keyPath: 'trackId' });
        }
      },
      blocked() {
        // Version upgrade blocked by another tab holding an older connection.
        // The openDB promise will hang until that tab closes or refreshes.
        console.warn('Database upgrade blocked. Close other tabs to continue.');
      },
    });
    opening
      .then((db) => db.clear(RETIRED_STORE))
      .catch((error) => console.warn('Could not free storage:', error));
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
  await db.put('projects', project);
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
  return deleted;
}

export async function restoreTrackData(data: TrackData): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(TRACK_DATA_STORES, 'readwrite');
  // Each row goes back to the store it was read from.
  for (const [name, row] of data) tx.objectStore(name).put(row as never);
  await tx.done;
}

export async function saveAudioData(
  trackId: string,
  data: ArrayBuffer,
): Promise<void> {
  const db = await getDB();
  await db.put('audioData', { trackId, data });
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

export async function saveTranscription(
  data: TranscriptionStoreData,
): Promise<void> {
  const db = await getDB();
  await db.put('transcriptions', data);
}

export async function loadTranscription(
  trackId: string,
): Promise<TranscriptionStoreData | null> {
  const db = await getDB();
  const entry = await db.get('transcriptions', trackId);
  return entry ?? null;
}

export async function deleteTranscription(trackId: string): Promise<void> {
  const db = await getDB();
  await db.delete('transcriptions', trackId);
}

export async function getStorageEstimate(): Promise<StorageEstimate> {
  if (navigator.storage?.estimate) {
    return navigator.storage.estimate();
  }
  return { usage: undefined, quota: undefined };
}

export function resetDB(): void {
  dbPromise = null;
}
