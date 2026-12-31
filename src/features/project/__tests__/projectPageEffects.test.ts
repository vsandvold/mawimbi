import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import * as storage from '../../storage/ProjectStorageService';
import {
  saveProject,
  saveAudioData,
  saveMelodyData,
  savePerceptsData,
  saveTranscription,
  loadProject,
  loadAudioData,
  loadMelodyData,
  loadPerceptsData,
  loadTranscription,
  resetDB,
  type StoredProject,
} from '../../storage/ProjectStorageService';
import {
  useAutoSave,
  useStoredTrackData,
  useLoadProject,
  useRestoreAudio,
  useProjectTeardown,
  useUploadFile,
} from '../projectPageEffects';
import {
  ADD_TRACK,
  SET_INITIAL_VOLUME,
  SET_TRACK_DURATION,
  type ProjectState,
} from '../projectPageReducer';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { type Track } from '../../tracks/types';

const { mockMessage } = vi.hoisted(() => ({ mockMessage: vi.fn() }));
vi.mock('../../../shared/message', () => ({ default: () => mockMessage }));

const mockInvalidate = vi.fn();
const mockInvalidateAll = vi.fn();
const mockRewind = vi.fn();
const mockResetTracks = vi.fn();
const mockDiscardRecording = vi.fn();
const mockHydrate = vi.fn();
const mockRemoveTranscription = vi.fn();
const mockResetTranscriptions = vi.fn();

vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => ({
    playbackService: { rewind: mockRewind },
    recordingService: { discardRecording: mockDiscardRecording },
    trackService: { reset: mockResetTracks },
    trackAnalysis: {
      invalidate: mockInvalidate,
      invalidateAll: mockInvalidateAll,
    },
    classificationService: {
      hydrate: mockHydrate,
    },
    transcriptionService: {
      removeTranscription: mockRemoveTranscription,
      reset: mockResetTranscriptions,
    },
  }),
}));

function createStoredProject(
  overrides: Partial<StoredProject> = {},
): StoredProject {
  return {
    id: 'test-id',
    title: 'Saved Project',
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
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

function createProjectState(
  overrides: Partial<ProjectState> = {},
): ProjectState {
  return {
    id: 'test-id',
    title: 'New project',
    tracks: [],
    nextColorId: 0,
    nextIndex: 0,
    ...overrides,
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
  });
  resetDB();
  mockInvalidate.mockClear();
  mockInvalidateAll.mockClear();
  mockResetTranscriptions.mockClear();
  mockRewind.mockClear();
  mockResetTracks.mockClear();
  mockDiscardRecording.mockClear();
});

describe('useLoadProject', () => {
  it('returns null while loading', () => {
    const { result } = renderHook(() => useLoadProject('test-id'));

    expect(result.current).toEqual({ project: null, hasFailed: false });
  });

  it('restores state from a stored project', async () => {
    const stored = createStoredProject();
    await saveProject(stored);

    const { result } = renderHook(() => useLoadProject('test-id'));

    await waitFor(() => {
      expect(result.current.project).not.toBeNull();
    });

    expect(result.current.project!.id).toBe('test-id');
    expect(result.current.project!.title).toBe('Saved Project');
    expect(result.current.project!.tracks).toHaveLength(1);
    expect(result.current.project!.nextColorId).toBe(1);
    expect(result.current.project!.nextIndex).toBe(1);
  });

  it('creates a new project when none exists', async () => {
    const { result } = renderHook(() => useLoadProject('new-id'));

    await waitFor(() => {
      expect(result.current.project).not.toBeNull();
    });

    expect(result.current.project!.id).toBe('new-id');
    expect(result.current.project!.title).toBe('New project');
    expect(result.current.project!.tracks).toEqual([]);
  });

  it('saves new project to IndexedDB immediately', async () => {
    const { result } = renderHook(() => useLoadProject('new-id'));

    await waitFor(() => {
      expect(result.current.project).not.toBeNull();
    });

    const stored = await loadProject('new-id');
    expect(stored).not.toBeNull();
    expect(stored!.id).toBe('new-id');
    expect(stored!.title).toBe('New project');
  });

  it('reports that the storage cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('blocked', 'UnknownError');
    });

    const { result } = renderHook(() => useLoadProject('test-id'));

    await waitFor(() => {
      expect(result.current).toEqual({ project: null, hasFailed: true });
    });
  });
});

describe('useAutoSave', () => {
  it('saves state to IndexedDB after state changes', async () => {
    const stored = createStoredProject({ createdAt: 1000, updatedAt: 1000 });
    await saveProject(stored);

    const initialState = createProjectState();
    const { rerender } = renderHook(({ state }) => useAutoSave(state), {
      initialProps: { state: initialState },
    });

    // First render is skipped — verify no extra save yet
    const beforeChange = await loadProject('test-id');
    expect(beforeChange!.title).toBe('Saved Project');

    // Simulate a state change
    const updatedState = createProjectState({ title: 'Updated Title' });
    rerender({ state: updatedState });

    await waitFor(async () => {
      const saved = await loadProject('test-id');
      expect(saved!.title).toBe('Updated Title');
    });
  });

  it('keeps the effects of the whole mix, and forgets them when they are off', async () => {
    const mixEffects = { crush: 0, tone: 0, echo: 30, space: 0 };
    const load = async () => {
      const { result, unmount } = renderHook(() => useLoadProject('test-id'));
      await waitFor(() => expect(result.current.project).not.toBeNull());
      unmount();
      return result.current.project!;
    };
    await saveProject(createStoredProject());
    const { rerender } = renderHook(({ state }) => useAutoSave(state), {
      initialProps: { state: createProjectState() },
    });
    rerender({ state: createProjectState({ mixEffects }) });
    await waitFor(async () =>
      expect((await load()).mixEffects).toEqual(mixEffects),
    );
    rerender({ state: createProjectState() });
    await waitFor(async () =>
      expect((await load()).mixEffects).toBeUndefined(),
    );
  });

  it('preserves createdAt from the original stored project', async () => {
    const stored = createStoredProject({ createdAt: 1000 });
    await saveProject(stored);

    const initialState = createProjectState();
    const { rerender } = renderHook(({ state }) => useAutoSave(state), {
      initialProps: { state: initialState },
    });

    const updatedState = createProjectState({ title: 'Changed' });
    rerender({ state: updatedState });

    await waitFor(async () => {
      const saved = await loadProject('test-id');
      expect(saved!.title).toBe('Changed');
    });

    const saved = await loadProject('test-id');
    expect(saved!.createdAt).toBe(1000);
  });

  // A pause before saving is a pause in which closing the page loses the
  // change, or in which Home still lists the project as it was.
  it('saves at once, and the last change last', async () => {
    await saveProject(createStoredProject({ createdAt: 1000 }));
    const { rerender, unmount } = renderHook(
      ({ state }) => useAutoSave(state),
      { initialProps: { state: createProjectState() } },
    );

    rerender({ state: createProjectState({ title: 'A' }) });
    rerender({ state: createProjectState({ title: 'B' }) });
    unmount();
    // Long enough to write, too short for a pause.
    await new Promise((resolve) => setTimeout(resolve, 50));

    const saved = await loadProject('test-id');
    expect(saved!.title).toBe('B');
    expect(saved!.createdAt).toBe(1000);
  });
});

describe('useAutoSave, when the project cannot be stored', () => {
  const FULL =
    'Your changes are not saved. Storage is full. Delete another project, or save a project file from the "More" menu.';
  const change = (title: string) => ({ state: createProjectState({ title }) });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  afterEach(() => vi.restoreAllMocks());

  it('warns once, and says when saving works again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const save = vi
      .spyOn(storage, 'saveProject')
      .mockRejectedValue(new DOMException('', 'QuotaExceededError'));
    const { rerender } = renderHook(({ state }) => useAutoSave(state), {
      initialProps: change('A'),
    });

    rerender(change('B'));
    await settle();
    rerender(change('C'));
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(mockMessage).toHaveBeenCalledOnce();
    const [text, options] = mockMessage.mock.calls[0];
    expect(text).toBe(FULL);
    expect(options).toMatchObject({ type: 'warning', isLasting: true });

    save.mockResolvedValue(undefined);
    rerender(change('D'));
    await settle();
    // In place of the warning, which would no longer be true.
    expect(mockMessage).toHaveBeenCalledTimes(2);
    expect(mockMessage).toHaveBeenLastCalledWith(
      'Your changes are saved again',
      { type: 'success', key: options.key },
    );

    save.mockRejectedValue(new Error('disk broken'));
    rerender(change('E'));
    await settle();
    expect(mockMessage).toHaveBeenLastCalledWith(
      'Your changes are not saved. Storing failed. To be safe, save a project file from the "More" menu.',
      options,
    );
  });

  it('says nothing when saving works', async () => {
    const save = vi.spyOn(storage, 'saveProject');
    const { rerender } = renderHook(({ state }) => useAutoSave(state), {
      initialProps: change('A'),
    });
    rerender(change('B'));
    await settle();
    expect(save).toHaveBeenCalledOnce();
    expect(mockMessage).not.toHaveBeenCalled();
  });
});

const mockCreateTrack = vi
  .fn()
  .mockResolvedValue({ trackId: 'track-1', initialVolume: 40, duration: 7 });
const mockRestoreTrack = vi
  .fn()
  .mockResolvedValue({ trackId: 'track-1', initialVolume: 40, duration: 7 });

vi.mock('../../tracks/useTrackService', () => ({
  useTrackService: () => ({
    createTrack: mockCreateTrack,
    restoreTrack: mockRestoreTrack,
  }),
}));

function createTrack(overrides: Partial<Track> = {}): Track {
  return {
    trackId: 'track-1',
    color: { r: 77, g: 238, b: 234 },
    fileName: 'drums.wav',
    index: 0,
    startTime: 0,
    ...overrides,
  };
}

describe('useRestoreAudio', () => {
  it('returns true while restoring audio', () => {
    const tracks = [createTrack()];
    saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    expect(result.current).toBe(true);
  });

  it('returns false after audio is restored', async () => {
    const tracks = [createTrack()];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });

  it('opens the project without a track whose sound cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tracks = [
      createTrack({ trackId: 'track-1', fileName: 'drums.wav' }),
      createTrack({ trackId: 'track-2', index: 1 }),
    ];
    await saveAudioData('track-2', new ArrayBuffer(16));
    vi.spyOn(storage, 'loadAudioData').mockRejectedValueOnce(
      new DOMException('no', 'NotReadableError'),
    );

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
    expect(mockRestoreTrack).toHaveBeenCalledTimes(1);
    expect(mockMessage).toHaveBeenCalledWith(
      'The sound of drums.wav could not be read',
      { type: 'error', key: 'restore-track-1' },
    );
  });

  it('calls restoreTrack for each track with audio data', async () => {
    const tracks = [
      createTrack({ trackId: 'track-1' }),
      createTrack({ trackId: 'track-2', index: 1 }),
    ];
    await saveAudioData('track-1', new ArrayBuffer(16));
    await saveAudioData('track-2', new ArrayBuffer(32));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    const emptyPersisted = {
      effects: undefined,
      // A track with no subdivision committed (or no confident tempo)
      // resolves to no sync — the fixed delay (spec 007 M4, #560).
      echoSync: null,
      isVoice: false,
      volume: undefined,
      mute: undefined,
      solo: undefined,
      pitchSemitones: undefined,
      clips: [expect.objectContaining({ start: 0, offset: 0 })],
    };
    expect(mockRestoreTrack).toHaveBeenCalledTimes(2);
    expect(mockRestoreTrack).toHaveBeenCalledWith(
      'track-1',
      expect.anything(),
      0,
      emptyPersisted,
    );
    expect(mockRestoreTrack).toHaveBeenCalledWith(
      'track-2',
      expect.anything(),
      0,
      emptyPersisted,
    );
  });

  it('hydrates the classification service from the persisted instrument', async () => {
    const tracks = [createTrack({ trackId: 'track-1', instrument: 'drums' })];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockHydrate).toHaveBeenCalledWith('track-1', 'drums');
    // Must land before restoreTrack: restoring fires AudioService's
    // onTrackCreated hook, and only an already-hydrated entry makes
    // classify() short-circuit instead of re-running inference.
    expect(mockHydrate.mock.invocationCallOrder[0]).toBeLessThan(
      mockRestoreTrack.mock.invocationCallOrder[0],
    );
  });

  it('does not hydrate a track with no persisted instrument', async () => {
    const tracks = [createTrack({ trackId: 'track-1' })];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockHydrate).not.toHaveBeenCalled();
  });

  it('names a track that this browser cannot decode, and loads the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockRestoreTrack.mockRejectedValueOnce(new Error('unknown format'));
    const tracks = [
      createTrack({ trackId: 'track-1', fileName: 'rare.opus' }),
      createTrack({ trackId: 'track-2' }),
    ];
    await saveAudioData('track-1', new ArrayBuffer(16));
    await saveAudioData('track-2', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => expect(result.current).toBe(false));
    expect(mockMessage).toHaveBeenCalledExactlyOnceWith(
      'This browser cannot play rare.opus',
      expect.objectContaining({ type: 'error' }),
    );
    expect(mockRestoreTrack).toHaveBeenCalledTimes(2);
    expect(await loadAudioData('track-1')).not.toBeNull();
  });

  it('uses startTime from track metadata', async () => {
    const tracks = [createTrack({ trackId: 'track-1', startTime: 3.5 })];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockRestoreTrack).toHaveBeenCalledWith(
      'track-1',
      expect.anything(),
      3.5,
      expect.objectContaining({}),
    );
  });

  it('passes persisted effect amounts from track metadata (spec 004 M5)', async () => {
    const effects = { crush: 0, space: 40, echo: 0, tone: 60 };
    const tracks = [createTrack({ trackId: 'track-1', effects })];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockRestoreTrack).toHaveBeenCalledWith(
      'track-1',
      expect.anything(),
      0,
      expect.objectContaining({ effects }),
    );
  });

  it('passes persisted volume/mute/solo from track metadata', async () => {
    const tracks = [
      createTrack({ trackId: 'track-1', volume: 42, mute: true, solo: false }),
    ];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockRestoreTrack).toHaveBeenCalledWith(
      'track-1',
      expect.anything(),
      0,
      expect.objectContaining({ volume: 42, mute: true, solo: false }),
    );
  });

  it('gives volume and duration to a track that was saved without, and only then', async () => {
    const tracks = [
      createTrack({ trackId: 'track-1' }),
      createTrack({ trackId: 'track-2', index: 1, volume: 0, duration: 3 }),
    ];
    await saveAudioData('track-1', new ArrayBuffer(16));
    await saveAudioData('track-2', new ArrayBuffer(16));
    const dispatch = vi.fn();

    const { result } = renderHook(() => useRestoreAudio(tracks, dispatch));

    await waitFor(() => expect(result.current).toBe(false));
    expect(dispatch.mock.calls).toEqual([
      [[SET_TRACK_DURATION, { trackId: 'track-1', duration: 7 }]],
      [[SET_INITIAL_VOLUME, { trackId: 'track-1', volume: 40 }]],
    ]);
  });

  it('skips tracks with missing audio data', async () => {
    const tracks = [createTrack({ trackId: 'track-1' })];
    // No audio data saved for track-1

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });

    expect(mockRestoreTrack).not.toHaveBeenCalled();
  });

  it('returns false immediately when no tracks exist', async () => {
    const { result } = renderHook(() => useRestoreAudio([], vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });

  it('handles restoreTrack failure gracefully', async () => {
    mockRestoreTrack.mockRejectedValueOnce(new Error('decode failed'));
    const tracks = [createTrack()];
    await saveAudioData('track-1', new ArrayBuffer(16));

    const { result } = renderHook(() => useRestoreAudio(tracks, vi.fn()));

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });
});

describe('useStoredTrackData', () => {
  it('deletes audio data when a track is removed', async () => {
    await saveAudioData('track-1', new ArrayBuffer(16));

    const initialTracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    // Remove the track
    rerender({ tracks: [] });

    await waitFor(async () => {
      const audio = await loadAudioData('track-1');
      expect(audio).toBeNull();
    });
  });

  it('does not delete audio for tracks that remain', async () => {
    await saveAudioData('track-1', new ArrayBuffer(16));
    await saveAudioData('track-2', new ArrayBuffer(32));

    const initialTracks = [
      createTrack({ trackId: 'track-1' }),
      createTrack({ trackId: 'track-2', index: 1 }),
    ];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    // Remove only track-1
    rerender({ tracks: [createTrack({ trackId: 'track-2', index: 0 })] });

    await waitFor(async () => {
      const audio1 = await loadAudioData('track-1');
      expect(audio1).toBeNull();
    });

    const audio2 = await loadAudioData('track-2');
    expect(audio2).not.toBeNull();
  });

  it('deletes percepts when a track is removed', async () => {
    await savePerceptsData({
      trackId: 'track-1',
      features: {} as PerceptualFeatures,
      effectsParamsHash: 'dry',
    });

    const initialTracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    rerender({ tracks: [] });

    await waitFor(async () => {
      expect(await loadPerceptsData('track-1')).toBeNull();
    });
  });

  it('deletes transcription data when a track is removed', async () => {
    await saveTranscription({
      trackId: 'track-1',
      language: 'en',
      segments: [
        {
          text: 'Hello',
          start: 0,
          end: 0.5,
          words: [{ text: 'Hello', start: 0, end: 0.5 }],
        },
      ],
    });

    const initialTracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    rerender({ tracks: [] });

    await waitFor(async () => {
      const transcription = await loadTranscription('track-1');
      expect(transcription).toBeNull();
    });
  });

  // mawimbi#540 (spec 006 M3) — melody had no delete counterpart before
  // this milestone (IndexedDB orphan audit finding): every single-track
  // deletion left its `melodies` entry behind forever.
  it('deletes melody data when a track is removed', async () => {
    await saveMelodyData({
      trackId: 'track-1',
      notes: [{ startTime: 0, endTime: 0.5, midiNote: 60, confidence: 0.9 }],
      timeResolution: 0.0029,
    });

    const initialTracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    rerender({ tracks: [] });

    await waitFor(async () => {
      const melody = await loadMelodyData('track-1');
      expect(melody).toBeNull();
    });
  });

  // Undoing an upload deletes the sound. Redoing it brought back a track that
  // was empty after a reload.
  it('puts the data back when the removal is undone', async () => {
    await saveAudioData('track-1', new ArrayBuffer(16));
    const tracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks } },
    );

    rerender({ tracks: [] });
    await waitFor(async () =>
      expect(await loadAudioData('track-1')).toBeNull(),
    );
    rerender({ tracks });
    await waitFor(async () =>
      expect((await loadAudioData('track-1'))?.byteLength).toBe(16),
    );
  });

  it.each([
    { steps: 'undo, redo', isKept: true },
    { steps: 'undo, redo, undo', isKept: false },
    { steps: 'undo, redo, undo, redo', isKept: true },
  ])('ends right after a quick "$steps"', async ({ steps, isKept }) => {
    await saveAudioData('track-1', new ArrayBuffer(16));
    const tracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks } },
    );
    for (const step of steps.split(', ')) {
      rerender({ tracks: step === 'undo' ? [] : tracks });
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(Boolean(await loadAudioData('track-1'))).toBe(isKept);
  });

  it('warns when a redone upload cannot be stored, and keeps the audio for the next try', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const restore = vi
      .spyOn(storage, 'restoreTrackData')
      .mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'));
    await saveAudioData('track-1', new ArrayBuffer(16));
    const tracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks } },
    );

    rerender({ tracks: [] });
    rerender({ tracks });
    await waitFor(() =>
      expect(mockMessage).toHaveBeenCalledExactlyOnceWith(
        'drums.wav is not saved. Storage is full. Delete another project, or save a project file from the "More" menu.',
        expect.objectContaining({ type: 'warning', isLasting: true }),
      ),
    );
    expect(await loadAudioData('track-1')).toBeNull();

    // There is nothing stored to read this time, only what was held.
    rerender({ tracks: [] });
    rerender({ tracks });
    await waitFor(async () =>
      expect((await loadAudioData('track-1'))?.byteLength).toBe(16),
    );
    expect(restore).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('drops the lyrics, even those still being written', () => {
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: [createTrack({ trackId: 'track-1' })] } },
    );
    rerender({ tracks: [] });
    expect(mockRemoveTranscription).toHaveBeenCalledWith('track-1');
  });

  // mawimbi#540 (spec 006 M3) — bounded memory.
  it('invalidates the analysis when a track is removed', () => {
    const initialTracks = [createTrack({ trackId: 'track-1' })];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    rerender({ tracks: [] });

    expect(mockInvalidate).toHaveBeenCalledWith('track-1');
  });

  it('does not invalidate the analysis of tracks that remain', () => {
    const initialTracks = [
      createTrack({ trackId: 'track-1' }),
      createTrack({ trackId: 'track-2', index: 1 }),
    ];
    const { rerender } = renderHook(
      ({ tracks }) => useStoredTrackData(tracks),
      { initialProps: { tracks: initialTracks } },
    );

    rerender({ tracks: [createTrack({ trackId: 'track-2', index: 0 })] });

    expect(mockInvalidate).toHaveBeenCalledOnce();
    expect(mockInvalidate).toHaveBeenCalledWith('track-1');
  });
});

describe('useProjectTeardown', () => {
  it('does not invalidate the cache while mounted', () => {
    renderHook(() => useProjectTeardown());

    expect(mockInvalidateAll).not.toHaveBeenCalled();
  });

  // Fires on ProjectPageContent unmounting — leaving the project for Home,
  // or switching to a different project (both remount it, keyed by id).
  it('invalidates every analysis on unmount', () => {
    const { unmount } = renderHook(() => useProjectTeardown());

    unmount();

    expect(mockInvalidateAll).toHaveBeenCalledOnce();
    expect(mockResetTranscriptions).toHaveBeenCalledOnce();
  });

  it('ends a take, stops playback and unloads every track on unmount', () => {
    const { unmount } = renderHook(() => useProjectTeardown());
    expect(mockResetTracks).not.toHaveBeenCalled();

    unmount();

    expect(mockDiscardRecording).toHaveBeenCalledOnce();
    expect(mockRewind).toHaveBeenCalledOnce();
    expect(mockResetTracks).toHaveBeenCalledOnce();
  });
});

describe('useUploadFile', () => {
  const file = new File(['audio'], 'drums.wav');

  const messageTypes = () => mockMessage.mock.calls.map(([, { type }]) => type);

  beforeEach(() => mockCreateTrack.mockClear());
  afterEach(() => vi.restoreAllMocks());

  it('adds the file as a track', async () => {
    const dispatch = vi.fn();
    const { result } = renderHook(() => useUploadFile(dispatch));

    result.current(file);

    await waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
    expect(dispatch).toHaveBeenCalledWith([
      ADD_TRACK,
      { trackId: 'track-1', fileName: 'drums.wav', duration: 7, volume: 40 },
    ]);
  });

  it('reports success only once the audio is stored', async () => {
    let finishStoring = () => {};
    vi.spyOn(storage, 'saveAudioData').mockReturnValue(
      new Promise((resolve) => (finishStoring = resolve)),
    );
    const dispatch = vi.fn();
    const { result } = renderHook(() => useUploadFile(dispatch));

    result.current(file);
    await waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
    expect(messageTypes()).toEqual(['loading']);

    finishStoring();
    await waitFor(() => expect(messageTypes()).toEqual(['loading', 'success']));
  });

  it.each([
    {
      error: new DOMException('', 'QuotaExceededError'),
      text: 'drums.wav is not saved. Storage is full. Delete another project, or save a project file from the "More" menu.',
    },
    {
      error: new Error('disk broken'),
      text: 'drums.wav is not saved. Storing failed. To be safe, save a project file from the "More" menu.',
    },
  ])('keeps the track and warns: "$text"', async ({ error, text }) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(storage, 'saveAudioData').mockRejectedValue(error);
    const askToKeep = vi.spyOn(storage, 'askToKeepStorage');
    const dispatch = vi.fn();
    const { result } = renderHook(() => useUploadFile(dispatch));

    result.current(file);

    await waitFor(() => expect(messageTypes()).toEqual(['loading', 'warning']));
    const [loading, warning] = mockMessage.mock.calls;
    // In place of the loading message, which would otherwise stay.
    expect(warning).toEqual([
      text,
      { type: 'warning', key: loading[1].key, isLasting: true },
    ]);
    expect(dispatch).toHaveBeenCalledOnce();
    expect(askToKeep).not.toHaveBeenCalled();
  });

  it('uploading a file again leaves the first message alone', () => {
    const { result } = renderHook(() => useUploadFile(vi.fn()));

    result.current(file);
    result.current(file);

    const [first, second] = mockMessage.mock.calls;
    expect(first[1].key).not.toBe(second[1].key);
  });

  it('drops a file that is still being read when the project closes', async () => {
    const { result, unmount } = renderHook(() => useUploadFile(vi.fn()));

    result.current(file);
    unmount();

    // A reader that starts later is done later: the dropped one had its time.
    await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = resolve;
      reader.readAsArrayBuffer(file);
    });
    expect(mockCreateTrack).not.toHaveBeenCalled();
  });
});
