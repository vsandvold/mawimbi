/**
 * What is known about a track's sound is found out once, stored, restored,
 * and forgotten with the track. Identical numbers after a reload would prove
 * nothing, because the analysis is deterministic. The logs of the worker tell
 * whether it was asked.
 */
import type { Page } from '@playwright/test';
import { expect, LONG_AUDIO, test, uploadAudioFile } from './fixtures';
import {
  getFirstTrackId,
  waitForBackgroundAnalysis,
} from './helpers/mawimbiBridge';
import { waitForRibbons } from './helpers/stringMode';

const PROJECT = '/project/analysis-test';
const STORES = [
  'projects',
  'audioData',
  'percepts',
  'melodies',
  'rhythms',
] as const;
const TIMEOUT_MS = 90_000;

test.describe('Track analysis', () => {
  test.beforeEach(() => test.setTimeout(TIMEOUT_MS));

  test('survives a reload without being done again', async ({ page }) => {
    const analysed = watchAnalyses(page);
    const trackId = await uploadAndStore(page);
    const before = await readAnalysis(page, trackId);
    expect(analysed()).toEqual(['percepts', 'melody', 'rhythm']);

    await page.reload();
    await waitForRibbons(page);
    await expect.poll(() => readAnalysis(page, trackId)).toEqual(before);
    expect(analysed()).toHaveLength(3);
  });

  // Tracks from before String mode have no percepts, but a picture of the
  // runway that nothing reads any more.
  test('is completed for a track of an older version', async ({ page }) => {
    const analysed = watchAnalyses(page);
    const trackId = await uploadAndStore(page);
    const before = await readAnalysis(page, trackId);
    await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('mawimbi-db');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction(['percepts', 'spectrograms'], 'readwrite');
      tx.objectStore('percepts').delete(id);
      tx.objectStore('spectrograms').put({ trackId: id });
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    }, trackId);
    expect(await storesWith(page, trackId, 'spectrograms')).toBe(true);

    await page.reload();
    await waitForRibbons(page);
    await expect.poll(() => readAnalysis(page, trackId)).toEqual(before);
    expect(analysed().slice(3)).toEqual(['percepts']);
    await expect.poll(() => storesWith(page, trackId, 'percepts')).toBe(true);
    expect(await storesWith(page, trackId, 'spectrograms')).toBe(false);
  });

  test('is forgotten when the project closes, and comes back with it', async ({
    page,
  }) => {
    const trackId = await uploadAndStore(page);
    const before = await readAnalysis(page, trackId);
    await page.locator('.floating-back-button').click();
    await expect.poll(() => readAnalysis(page, trackId)).toBeNull();

    await page.locator('.home__project-item').first().click();
    await waitForRibbons(page);
    await expect.poll(() => readAnalysis(page, trackId)).toEqual(before);
  });

  test('is forgotten when the upload is undone, until it is redone', async ({
    page,
  }) => {
    const trackId = await uploadAndStore(page);
    await page.getByTitle('Undo').click();
    await expect.poll(() => readAnalysis(page, trackId)).toBeNull();
    await expect.poll(() => storesWith(page, trackId, 'percepts')).toBe(false);

    // Redone, the track is whole again, its sound included.
    await page.getByTitle('Redo').click();
    await expect.poll(() => storesWith(page, trackId, 'audioData')).toBe(true);
    await expect.poll(() => storesWith(page, trackId, 'projects')).toBe(true);
    await page.reload();
    await waitForRibbons(page);
  });
});

/** The kinds of analysis the worker was asked for, in order. */
function watchAnalyses(page: Page): () => string[] {
  const kinds: string[] = [];
  page.on('console', (message) => {
    const [, kind] = /^\[(\w+)\] Analysing /.exec(message.text()) ?? [];
    if (kind) kinds.push(kind);
  });
  return () => kinds;
}

async function uploadAndStore(page: Page): Promise<string> {
  await page.goto(PROJECT);
  await uploadAudioFile(page, LONG_AUDIO);
  await waitForRibbons(page);
  const trackId = await getFirstTrackId(page);
  await waitForBackgroundAnalysis(page, trackId);
  for (const store of STORES) {
    await expect.poll(() => storesWith(page, trackId, store)).toBe(true);
  }
  return trackId;
}

function readAnalysis(page: Page, trackId: string) {
  return page.evaluate((id) => {
    const analysis = window.__mawimbi!.trackAnalysis.get(id);
    if (!analysis) return null;
    const { percepts, melody, rhythm } = analysis;
    return {
      frames: percepts.count,
      loudness: Array.from(percepts.loudness.slice(0, 40)),
      notes: melody?.notes,
      rhythm,
    };
  }, trackId);
}

/** Whether the store holds something about the track. */
function storesWith(page: Page, trackId: string, store: string) {
  return page.evaluate(
    ([id, name]) =>
      new Promise<boolean>((resolve, reject) => {
        const request = indexedDB.open('mawimbi-db');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const rows = db.transaction(name).objectStore(name).getAll();
          rows.onsuccess = () => {
            db.close();
            const holds = (row: { trackId?: string; tracks?: unknown }) =>
              row.trackId === id || JSON.stringify(row.tracks)?.includes(id);
            resolve(rows.result.some(holds));
          };
        };
      }),
    [trackId, store] as const,
  );
}
