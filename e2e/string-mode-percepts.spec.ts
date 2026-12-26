/**
 * Spec 010, milestone 2: what String mode draws from is analysed once, kept,
 * and restored. Identical numbers after a reload would prove nothing, because
 * the analysis is deterministic. The logs of the two branches tell them apart.
 */
import type { Page } from '@playwright/test';
import { expect, SHORT_AUDIO, test, uploadAudioFile } from './fixtures';
import { getFirstTrackId } from './helpers/mawimbiBridge';

function watchLogs(page: Page) {
  const logs: string[] = [];
  page.on('console', (message) => logs.push(message.text()));
  return (text: string) => logs.filter((log) => log.includes(text)).length;
}

const heardFrames = (page: Page, trackId: string) =>
  page.evaluate(
    (id) => window.__mawimbi?.spectrogramCache.getPercepts(id)?.count ?? 0,
    trackId,
  );

/** Whether each store holds a row for the track; deletes from one if asked. */
function storedRows(page: Page, trackId: string, remove?: string) {
  return page.evaluate(
    ([id, gone]) =>
      new Promise<{ project: boolean; tiles: boolean; percepts: boolean }>(
        (resolve, reject) => {
          const request = indexedDB.open('mawimbi-db');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction(
              ['projects', 'spectrograms', 'percepts'],
              'readwrite',
            );
            if (gone) tx.objectStore(gone).delete(id!);
            const projects = tx.objectStore('projects').getAll();
            const tiles = tx.objectStore('spectrograms').get(id!);
            const percepts = tx.objectStore('percepts').get(id!);
            tx.oncomplete = () => {
              db.close();
              resolve({
                project: JSON.stringify(projects.result).includes(id!),
                tiles: Boolean(tiles.result),
                percepts: Boolean(percepts.result),
              });
            };
          };
        },
      ),
    [trackId, remove] as const,
  );
}

const ALL = { project: true, tiles: true, percepts: true };

test.describe('String mode percepts', () => {
  test('survive a reload and are restored, not analysed again', async ({
    page,
  }) => {
    const seen = watchLogs(page);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, SHORT_AUDIO);
    const trackId = await getFirstTrackId(page);
    await expect.poll(() => heardFrames(page, trackId)).toBeGreaterThan(0);
    const frames = await heardFrames(page, trackId);
    await expect.poll(() => storedRows(page, trackId)).toEqual(ALL);
    // The first analysis delivered them. It never took a CQT of its own.
    expect(seen('[percepts] Extracted')).toBe(0);

    await page.reload();
    await expect.poll(() => heardFrames(page, trackId)).toBe(frames);
    expect(seen('[percepts] Restored')).toBe(1);
    expect(seen('[percepts] Extracted')).toBe(0);
  });

  test('are made for a track that was saved without them', async ({ page }) => {
    const seen = watchLogs(page);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, SHORT_AUDIO);
    const trackId = await getFirstTrackId(page);
    await expect.poll(() => storedRows(page, trackId)).toEqual(ALL);
    const frames = await heardFrames(page, trackId);
    await storedRows(page, trackId, 'percepts');

    await page.reload();
    await expect.poll(() => heardFrames(page, trackId)).toBe(frames);
    expect(seen('[percepts] Extracted')).toBe(1);
    await expect.poll(() => storedRows(page, trackId)).toEqual(ALL);
  });
});
