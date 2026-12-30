import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';

const { mockOpenDB } = vi.hoisted(() => ({
  mockOpenDB: vi.fn(),
}));

vi.mock('idb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('idb')>();
  return {
    ...actual,
    openDB: (...args: Parameters<typeof actual.openDB>) =>
      mockOpenDB(...args) ?? actual.openDB(...args),
  };
});

import {
  listProjects,
  loadAudioData,
  resetDB,
  saveAudioData,
} from '../ProjectStorageService';
import { loadRender, resetRenderDB, saveRender } from '../RenderStorage';

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
  });
  resetDB();
  resetRenderDB();
  mockOpenDB.mockReset();
});

describe('ProjectStorageService error recovery', () => {
  it('retries after a failed DB open instead of caching the rejected promise', async () => {
    // First call: openDB returns a promise that rejects
    mockOpenDB.mockRejectedValueOnce(new Error('upgrade blocked'));

    await expect(listProjects()).rejects.toThrow('upgrade blocked');

    // Subsequent calls should retry with real openDB (mockOpenDB returns undefined → falls through)
    const projects = await listProjects();
    expect(projects).toEqual([]);
  });

  describe('when the storage is full', () => {
    const full = new DOMException('full', 'QuotaExceededError');
    const render = {
      trackId: 'a',
      kind: 'track',
      key: '2',
      sampleRate: 48000,
      channelCount: 1,
      peak: 1,
      samples: new Blob(),
    } as const;

    /** Fails until what was rendered is gone. */
    const failWhileFull = () =>
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
        throw full;
      });

    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('gives up what was rendered for what the user added', async () => {
      await saveRender(render);
      failWhileFull();
      await saveAudioData('b', new ArrayBuffer(3));
      expect((await loadAudioData('b'))?.byteLength).toBe(3);
      expect(await loadRender('a', 'track', '2')).toBeNull();
    });

    it('fails when there is nothing to give up', async () => {
      failWhileFull();
      await expect(saveAudioData('b', new ArrayBuffer(3))).rejects.toBe(full);
    });
  });
});
