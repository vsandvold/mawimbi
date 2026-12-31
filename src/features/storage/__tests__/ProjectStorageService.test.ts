import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { mockTrack } from '../../../testUtils';
import {
  addProject,
  saveProject,
  loadProject,
  listProjects,
  deleteProject,
  deleteTrackData,
  restoreTrackData,
  saveAudioData,
  loadAudioData,
  deleteAudioData,
  saveMelodyData,
  loadMelodyData,
  deleteMelodyData,
  saveRhythmData,
  loadRhythmData,
  deleteRhythmData,
  saveTranscription,
  loadTranscription,
  loadFindings,
  askToKeepStorage,
  getStorageEstimate,
  isStorageKept,
  resetDB,
  TRACK_DATA_STORES,
  type StoredProject,
  type MelodyStoreData,
  type RhythmStoreData,
  type TranscriptionStoreData,
} from '../ProjectStorageService';

function createProject(overrides: Partial<StoredProject> = {}): StoredProject {
  return {
    id: 'project-1',
    title: 'Test Project',
    tracks: [],
    nextColorId: 0,
    nextIndex: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function createMelodyData(trackId: string): MelodyStoreData {
  return {
    trackId,
    notes: [
      { startTime: 0.1, endTime: 0.5, midiNote: 60, confidence: 0.9 },
      { startTime: 0.6, endTime: 1.0, midiNote: 64, confidence: 0.85 },
    ],
    timeResolution: 0.0029,
  };
}

function createRhythmData(trackId: string): RhythmStoreData {
  return {
    trackId,
    bpm: 120.5,
    confidence: 3.4,
    ticks: [0.5, 1.0, 1.5],
    onsets: [0.02, 0.51, 1.01, 1.49],
  };
}

function createTranscriptionData(trackId: string): TranscriptionStoreData {
  return {
    trackId,
    language: 'en',
    segments: [
      {
        text: 'Hello world',
        start: 0.0,
        end: 1.5,
        words: [
          { text: 'Hello', start: 0.0, end: 0.7 },
          { text: 'world', start: 0.8, end: 1.5 },
        ],
      },
    ],
  };
}

beforeEach(() => {
  // Fresh IndexedDB for each test
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
  });
  resetDB();
});

describe('ProjectStorageService', () => {
  describe('adding a project with its sound', () => {
    const tracks = ['a', 'b'].map((trackId) => mockTrack({ trackId }));
    const project = createProject({ tracks });
    const rhythms = { bpm: 120, confidence: 3, ticks: [0.5], onsets: [] };
    // Longer than an unused transaction stays open.
    const loadSlowly = async (trackId: string) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        audio: new TextEncoder().encode(trackId).buffer,
        findings: { rhythms },
      };
    };

    it('stores all of it, one track after the other', async () => {
      let loading = 0;
      await addProject(project, async (trackId) => {
        expect(++loading).toBe(1);
        const data = await loadSlowly(trackId);
        loading--;
        return data;
      });
      expect(await loadProject(project.id)).toEqual(project);
      for (const { trackId } of tracks) {
        const data = await loadAudioData(trackId);
        expect(new TextDecoder().decode(data!)).toBe(trackId);
        expect(await loadRhythmData(trackId)).toEqual({ trackId, ...rhythms });
        expect(await loadFindings(trackId)).toEqual({ rhythms });
      }
    });

    it('takes what another project knows, so that lyrics are not found again', async () => {
      const lyrics = createTranscriptionData('old');
      await saveTranscription(lyrics);
      const findings = await loadFindings('old');
      const audio = new ArrayBuffer(1);
      await addProject(project, async () => ({ audio, findings }));
      expect(await loadTranscription('a')).toMatchObject({
        trackId: 'a',
        segments: lyrics.segments,
      });
    });

    it('stores nothing when a sound cannot be read', async () => {
      const failure = new Error('damaged');
      const adding = addProject(project, async (trackId) => {
        if (trackId === 'b') throw failure;
        return loadSlowly(trackId);
      });
      await expect(adding).rejects.toBe(failure);
      expect(await listProjects()).toEqual([]);
      expect(await loadAudioData('a')).toBeNull();
      expect(await loadRhythmData('a')).toBeNull();
    });

    it('leaves a project alone that has the same id', async () => {
      await saveProject(createProject({ title: 'Mine' }));
      await expect(addProject(project, loadSlowly)).rejects.toThrow();
      expect((await loadProject(project.id))?.title).toBe('Mine');
      expect(await loadAudioData('a')).toBeNull();
    });
  });

  describe('project CRUD', () => {
    it('saves and loads a project', async () => {
      const project = createProject();
      await saveProject(project);

      const loaded = await loadProject('project-1');
      expect(loaded).toEqual(project);
    });

    it('returns null for non-existent project', async () => {
      const loaded = await loadProject('does-not-exist');
      expect(loaded).toBeNull();
    });

    it('updates an existing project on save', async () => {
      await saveProject(createProject());
      await saveProject(createProject({ title: 'Updated', updatedAt: 2000 }));

      const loaded = await loadProject('project-1');
      expect(loaded?.title).toBe('Updated');
      expect(loaded?.updatedAt).toBe(2000);
    });

    it('lists projects sorted by updatedAt descending', async () => {
      await saveProject(createProject({ id: 'a', updatedAt: 100 }));
      await saveProject(createProject({ id: 'b', updatedAt: 300 }));
      await saveProject(createProject({ id: 'c', updatedAt: 200 }));

      const projects = await listProjects();
      expect(projects.map((p) => p.id)).toEqual(['b', 'c', 'a']);
    });

    it('returns empty array when no projects exist', async () => {
      const projects = await listProjects();
      expect(projects).toEqual([]);
    });

    it('deletes a project', async () => {
      await saveProject(createProject());
      await deleteProject('project-1');

      const loaded = await loadProject('project-1');
      expect(loaded).toBeNull();
    });

    it('deleting a non-existent project does not throw', async () => {
      await expect(deleteProject('does-not-exist')).resolves.toBeUndefined();
    });

    it('saves and loads project with tracks', async () => {
      const project = createProject({
        tracks: [
          {
            trackId: 'track-1',
            color: { r: 77, g: 238, b: 234 },
            fileName: 'drums.wav',
            index: 0,
            startTime: 0,
          },
        ],
        nextColorId: 1,
        nextIndex: 1,
      });
      await saveProject(project);

      const loaded = await loadProject('project-1');
      expect(loaded?.tracks).toHaveLength(1);
      expect(loaded?.tracks[0].fileName).toBe('drums.wav');
    });

    it("round-trips a track's tempo estimate", async () => {
      // The rhythm analysis scalars ride on the track record (spec 007 #559)
      // rather than in the `rhythms` store row, so a reloaded project shows
      // the BPM badge without waiting for a per-track store read.
      const project = createProject({
        tracks: [
          {
            trackId: 'track-1',
            color: { r: 77, g: 238, b: 234 },
            fileName: 'drums.wav',
            index: 0,
            startTime: 0,
            tempo: { bpm: 119.84, confidence: 3.77 },
          },
        ],
        nextColorId: 1,
        nextIndex: 1,
      });
      await saveProject(project);

      const loaded = await loadProject('project-1');
      expect(loaded?.tracks[0].tempo).toEqual({
        bpm: 119.84,
        confidence: 3.77,
      });
    });
  });

  describe('deleteProject cleans up related data', () => {
    it('deletes associated audio, melody, rhythm, and transcription data', async () => {
      const project = createProject({
        tracks: [
          {
            trackId: 'track-1',
            color: { r: 77, g: 238, b: 234 },
            fileName: 'drums.wav',
            index: 0,
            startTime: 0,
          },
          {
            trackId: 'track-2',
            color: { r: 116, g: 238, b: 21 },
            fileName: 'bass.wav',
            index: 1,
            startTime: 0,
          },
        ],
      });
      await saveProject(project);
      await saveAudioData('track-1', new ArrayBuffer(100));
      await saveAudioData('track-2', new ArrayBuffer(200));
      await saveMelodyData(createMelodyData('track-1'));
      await saveMelodyData(createMelodyData('track-2'));
      await saveRhythmData(createRhythmData('track-1'));
      await saveRhythmData(createRhythmData('track-2'));
      await saveTranscription(createTranscriptionData('track-1'));
      await saveTranscription(createTranscriptionData('track-2'));

      await deleteProject('project-1');

      expect(await loadAudioData('track-1')).toBeNull();
      expect(await loadAudioData('track-2')).toBeNull();
      expect(await loadMelodyData('track-1')).toBeNull();
      expect(await loadMelodyData('track-2')).toBeNull();
      expect(await loadRhythmData('track-1')).toBeNull();
      expect(await loadRhythmData('track-2')).toBeNull();
      expect(await loadTranscription('track-1')).toBeNull();
      expect(await loadTranscription('track-2')).toBeNull();
    });
  });

  // Code review finding (mawimbi#540 follow-up): `deleteTrackData` and
  // `deleteProject`'s per-track loop now share the same `TRACK_DATA_STORES`
  // list instead of each hand-maintaining its own — this is the single-
  // track counterpart used by `useStoredTrackData`.
  describe('deleteTrackData', () => {
    it('deletes audio, melody, rhythm, and transcription data for one track', async () => {
      await saveAudioData('track-1', new ArrayBuffer(100));
      await saveMelodyData(createMelodyData('track-1'));
      await saveRhythmData(createRhythmData('track-1'));
      await saveTranscription(createTranscriptionData('track-1'));

      await deleteTrackData('track-1');

      expect(await loadAudioData('track-1')).toBeNull();
      expect(await loadMelodyData('track-1')).toBeNull();
      expect(await loadRhythmData('track-1')).toBeNull();
      expect(await loadTranscription('track-1')).toBeNull();
    });

    it('returns what it deleted, which can be put back', async () => {
      await saveAudioData('track-1', new ArrayBuffer(100));
      await saveMelodyData(createMelodyData('track-1'));

      const deleted = await deleteTrackData('track-1');
      expect(await loadAudioData('track-1')).toBeNull();
      await restoreTrackData(deleted);

      expect((await loadAudioData('track-1'))?.byteLength).toBe(100);
      expect(await loadMelodyData('track-1')).toEqual(
        createMelodyData('track-1'),
      );
      expect(await loadRhythmData('track-1')).toBeNull();
    });

    // Store parity (spec 008 milestone 2, #568): a new per-track store is
    // only safe once it is a member of the shared list *both* delete paths
    // iterate. Asserting membership directly — not just that today's two
    // call sites happen to clean it up — is what catches the failure mode
    // mawimbi#540 actually shipped: a standalone delete added at one call
    // site, leaving the other to drift.
    it('sweeps every store in TRACK_DATA_STORES, rhythms and percepts included', () => {
      expect([...TRACK_DATA_STORES]).toEqual([
        'audioData',
        'melodies',
        'rhythms',
        'percepts',
        'transcriptions',
      ]);
    });

    it('does not affect other tracks', async () => {
      await saveAudioData('track-1', new ArrayBuffer(100));
      await saveAudioData('track-2', new ArrayBuffer(200));

      await deleteTrackData('track-1');

      expect(await loadAudioData('track-1')).toBeNull();
      expect(await loadAudioData('track-2')).not.toBeNull();
    });

    it('deleting an unknown track does not throw', async () => {
      expect((await deleteTrackData('does-not-exist')).size).toBe(0);
    });
  });

  describe('audio data CRUD', () => {
    it('saves and loads audio data', async () => {
      const buffer = new ArrayBuffer(1024);
      new Uint8Array(buffer).fill(42);

      await saveAudioData('track-1', buffer);
      const loaded = await loadAudioData('track-1');

      expect(loaded!.byteLength).toBe(1024);
      expect(new Uint8Array(loaded!)[0]).toBe(42);
    });

    it('returns null for non-existent audio data', async () => {
      const loaded = await loadAudioData('does-not-exist');
      expect(loaded).toBeNull();
    });

    it('overwrites existing audio data', async () => {
      await saveAudioData('track-1', new ArrayBuffer(100));
      await saveAudioData('track-1', new ArrayBuffer(200));

      const loaded = await loadAudioData('track-1');
      expect(loaded!.byteLength).toBe(200);
    });

    it('deletes audio data', async () => {
      await saveAudioData('track-1', new ArrayBuffer(100));
      await deleteAudioData('track-1');

      const loaded = await loadAudioData('track-1');
      expect(loaded).toBeNull();
    });

    it('deleting non-existent audio data does not throw', async () => {
      await expect(deleteAudioData('does-not-exist')).resolves.toBeUndefined();
    });
  });

  describe('melody data CRUD', () => {
    it('saves and loads melody data', async () => {
      const data = createMelodyData('track-1');
      await saveMelodyData(data);

      const loaded = await loadMelodyData('track-1');
      expect(loaded?.trackId).toBe('track-1');
      expect(loaded?.timeResolution).toBe(0.0029);
      expect(loaded?.notes).toHaveLength(2);
      expect(loaded?.notes[0]).toEqual({
        startTime: 0.1,
        endTime: 0.5,
        midiNote: 60,
        confidence: 0.9,
      });
    });

    it('returns null for non-existent melody data', async () => {
      const loaded = await loadMelodyData('does-not-exist');
      expect(loaded).toBeNull();
    });

    it('overwrites existing melody data', async () => {
      await saveMelodyData(createMelodyData('track-1'));
      const updated = createMelodyData('track-1');
      updated.timeResolution = 0.005;
      await saveMelodyData(updated);

      const loaded = await loadMelodyData('track-1');
      expect(loaded?.timeResolution).toBe(0.005);
    });

    it('deletes melody data', async () => {
      await saveMelodyData(createMelodyData('track-1'));
      await deleteMelodyData('track-1');

      const loaded = await loadMelodyData('track-1');
      expect(loaded).toBeNull();
    });

    it('deleting non-existent melody data does not throw', async () => {
      await expect(deleteMelodyData('does-not-exist')).resolves.toBeUndefined();
    });
  });

  describe('rhythm data CRUD', () => {
    it('saves and loads rhythm data', async () => {
      const data = createRhythmData('track-1');
      await saveRhythmData(data);

      const loaded = await loadRhythmData('track-1');
      expect(loaded).toEqual(data);
    });

    it('returns null for non-existent rhythm data', async () => {
      expect(await loadRhythmData('does-not-exist')).toBeNull();
    });

    it('overwrites existing rhythm data', async () => {
      await saveRhythmData(createRhythmData('track-1'));
      await saveRhythmData({
        ...createRhythmData('track-1'),
        bpm: 90,
        ticks: [0.66, 1.33],
      });

      const loaded = await loadRhythmData('track-1');
      expect(loaded?.bpm).toBe(90);
      expect(loaded?.ticks).toEqual([0.66, 1.33]);
    });

    it('deletes rhythm data', async () => {
      await saveRhythmData(createRhythmData('track-1'));
      await deleteRhythmData('track-1');

      expect(await loadRhythmData('track-1')).toBeNull();
    });

    it('deleting non-existent rhythm data does not throw', async () => {
      await expect(deleteRhythmData('does-not-exist')).resolves.toBeUndefined();
    });
  });

  describe('transcription data CRUD', () => {
    it('saves and loads transcription data', async () => {
      const data = createTranscriptionData('track-1');
      await saveTranscription(data);

      const loaded = await loadTranscription('track-1');
      expect(loaded?.trackId).toBe('track-1');
      expect(loaded?.language).toBe('en');
      expect(loaded?.segments).toHaveLength(1);
      expect(loaded?.segments[0].text).toBe('Hello world');
      expect(loaded?.segments[0].words).toHaveLength(2);
      expect(loaded?.segments[0].words[0]).toEqual({
        text: 'Hello',
        start: 0.0,
        end: 0.7,
      });
    });

    it('returns null for non-existent transcription data', async () => {
      const loaded = await loadTranscription('does-not-exist');
      expect(loaded).toBeNull();
    });

    it('overwrites existing transcription data', async () => {
      await saveTranscription(createTranscriptionData('track-1'));
      const updated = createTranscriptionData('track-1');
      updated.language = 'fr';
      await saveTranscription(updated);

      const loaded = await loadTranscription('track-1');
      expect(loaded?.language).toBe('fr');
    });

    it('has none for lyrics of an earlier version', async () => {
      // As it was stored before the whole recording was heard.
      await restoreTrackData(
        new Map([['transcriptions', createTranscriptionData('track-1')]]),
      );
      expect(await loadTranscription('track-1')).toBeNull();
    });
  });

  describe('getStorageEstimate', () => {
    it('returns storage estimate from navigator API', async () => {
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockResolvedValue({ usage: 1024, quota: 1048576 }),
        },
        configurable: true,
      });

      const estimate = await getStorageEstimate();
      expect(estimate.usage).toBe(1024);
      expect(estimate.quota).toBe(1048576);
    });

    it('returns undefined values when storage API is unavailable', async () => {
      Object.defineProperty(navigator, 'storage', {
        value: undefined,
        configurable: true,
      });

      const estimate = await getStorageEstimate();
      expect(estimate.usage).toBeUndefined();
      expect(estimate.quota).toBeUndefined();
    });
  });

  describe('keeping the data', () => {
    function stubStorage(value: Partial<StorageManager> | undefined) {
      Object.defineProperty(navigator, 'storage', {
        value,
        configurable: true,
      });
    }

    it('asks the browser once', async () => {
      const persist = vi.fn().mockResolvedValue(false);
      stubStorage({ persist });

      await askToKeepStorage();
      await askToKeepStorage();

      expect(persist).toHaveBeenCalledOnce();
    });

    it('goes on, and does not ask again, when asking fails', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const persist = vi.fn().mockRejectedValue(new Error('no'));
      stubStorage({ persist });

      await askToKeepStorage();
      await askToKeepStorage();

      expect(persist).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });

    it.each([{ value: undefined }, { value: {} }])(
      'does without the function: $value',
      async ({ value }) => {
        stubStorage(value);

        await expect(askToKeepStorage()).resolves.toBeUndefined();
        expect(await isStorageKept()).toBe(false);
      },
    );

    it('says what the browser answered', async () => {
      stubStorage({ persisted: async () => true });
      expect(await isStorageKept()).toBe(true);
      stubStorage({ persisted: async () => false });
      expect(await isStorageKept()).toBe(false);
      stubStorage({ persisted: () => Promise.reject(new Error('no')) });
      expect(await isStorageKept()).toBe(false);
    });
  });
});
