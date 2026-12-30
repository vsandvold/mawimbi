// What was rendered for the pitch, length, Crush or Tone of a track or of its
// parts, kept so that an opened project does not have to render it again.
//
// It is a cache in a database of its own: it can always be made again, takes
// far more room than what the user stored, and goes first when that runs out.

import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

const DB_NAME = 'mawimbi-renders';
const DB_VERSION = 1;

/** The whole track at another pitch, or a part of it. */
export type RenderKind = 'track' | 'part';

export type RenderRow = {
  trackId: string;
  kind: RenderKind;
  /** What was asked for. Another key is another sound. */
  key: string;
  sampleRate: number;
  channelCount: number;
  /** What 32767 stands for. */
  peak: number;
  /** 16-bit samples, one channel after the other. */
  samples: Blob;
};

interface RenderDB extends DBSchema {
  renders: { key: [string, RenderKind, string]; value: RenderRow };
}

let dbPromise: Promise<IDBPDatabase<RenderDB>> | null = null;

function getDB(): Promise<IDBPDatabase<RenderDB>> {
  dbPromise ??= openDB<RenderDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('renders', { keyPath: ['trackId', 'kind', 'key'] });
    },
  }).catch((error) => {
    // The next call tries again.
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

export async function loadRender(
  trackId: string,
  kind: RenderKind,
  key: string,
): Promise<RenderRow | null> {
  const db = await getDB();
  return (await db.get('renders', [trackId, kind, key])) ?? null;
}

export async function saveRender(row: RenderRow): Promise<void> {
  const db = await getDB();
  await db.put('renders', row);
}

/** Deletes what a track has of a kind, but for `keys`. */
export async function deleteOtherRenders(
  trackId: string,
  kind: RenderKind,
  keys: ReadonlySet<string>,
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('renders', 'readwrite');
  // An empty list comes after every text.
  const range = IDBKeyRange.bound([trackId, kind], [trackId, kind, []]);
  for (const stored of await tx.store.getAllKeys(range)) {
    if (!keys.has(stored[2])) void tx.store.delete(stored);
  }
  await tx.done;
}

export async function deleteRenders(trackIds: string[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('renders', 'readwrite');
  for (const trackId of trackIds) {
    void tx.store.delete(IDBKeyRange.bound([trackId], [trackId, []]));
  }
  await tx.done;
}

/** Makes room. Returns whether there was anything to delete. */
export async function clearRenders(): Promise<boolean> {
  const db = await getDB();
  const count = await db.count('renders');
  if (count > 0) await db.clear('renders');
  return count > 0;
}

export function resetRenderDB(): void {
  dbPromise = null;
}
