import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MelodyData } from '../../transcription/MelodyExtractor';
import type { SpectrogramData } from '../OfflineAnalyser';
import {
  loadMelodyData,
  loadPerceptsData,
  loadRhythmData,
  loadSpectrogramData,
  resetDB,
  saveMelodyData,
  savePerceptsData,
  saveRhythmData,
  saveSpectrogramData,
  type MelodyStoreData,
  type SpectrogramStoreData,
} from '../../project/ProjectStorageService';
import type { TrackSpectrogramEntry } from '../SpectrogramCache';
import { type TrackColor } from '../../tracks/types';
import { type EffectAmounts } from '../../tracks/EffectsChain';
import {
  fromMelodyStoreData,
  fromSpectrogramStoreData,
  toMelodyStoreData,
  toRhythmStoreData,
  toSpectrogramStoreData,
  useSpectrogramCache,
} from '../useSpectrogramCache';
import type { RhythmData } from '../../rhythm/RhythmAnalyser';
import type { PerceptualFeatures } from '../../stringmode/perceptualFeatures';

const COLOR: TrackColor = { r: 77, g: 238, b: 234 };
// The active effects in chain order, then the four macro amounts in that
// same order, then the echo's resolved delay time — the fixed default here,
// since none of these fixtures is tempo-synced (#560).
const DRY_HASH = '[]:0:0:0:0:0.250';
// The three-field hash a pre-spec-007 build persisted (space:echo:tone),
// before Crush joined EFFECT_ORDER ahead of them (#558).
const LEGACY_DRY_HASH = '0:0:0';
// The four-field hash the build between #558 and #560 persisted, before the
// echo's delay time joined.
const LEGACY_CRUSH_ERA_DRY_HASH = '0:0:0:0';
const SPACE_50: EffectAmounts = { crush: 0, space: 50, echo: 0, tone: 0 };
const SPACE_50_HASH = '[space]:0:50:0:0:0.250';

const MOCK_DATA: SpectrogramData = {
  frequencyFrames: [new Uint8Array([10, 20]), new Uint8Array([30, 40])],
  timeResolution: 0.025,
  frequencyBinCount: 2,
  sampleRate: 44100,
  duration: 0.05,
  totalFrames: 2,
};

const MOCK_MELODY: MelodyData = {
  notes: [{ startTime: 0.1, endTime: 0.5, midiNote: 60, confidence: 0.9 }],
  timeResolution: 0.0029,
};

const MOCK_ENTRY: TrackSpectrogramEntry = {
  data: MOCK_DATA,
  tiles: [],
  analysisComplete: true,
};

const MOCK_ENTRY_WITH_MELODY: TrackSpectrogramEntry = {
  data: MOCK_DATA,
  tiles: [],
  melody: MOCK_MELODY,
  analysisComplete: true,
};

const mockGetEntry = vi.fn();
const mockAnalyse = vi.fn();
const mockRestore = vi.fn();
const mockGetMelody = vi.fn();
const mockSetMelody = vi.fn();
const mockGetRhythm = vi.fn();
const mockSetRhythm = vi.fn();
const mockExtractMelodyInWorker = vi.fn();
const mockExtractRhythmInWorker = vi.fn();
const mockGetPercepts = vi.fn();
const mockSetPercepts = vi.fn();
const mockExtractPerceptsInWorker = vi.fn();
const mockAnalyseToResult = vi.fn();
const mockSetEntry = vi.fn();
const mockSubscribeToEntry = vi.fn();
const mockReleaseFrames = vi.fn();

const MOCK_RHYTHM: RhythmData = {
  bpm: 120,
  confidence: 3,
  ticks: [0.5, 1.0],
  onsets: [0.02, 0.51, 1.01],
};

const percepts = (count: number): PerceptualFeatures => ({
  hop: 0.025,
  count,
  loudness: new Float32Array(count),
  pitch: new Float32Array(count),
  tonalness: new Float32Array(count),
  noisiness: new Float32Array(count),
  tristimulus: new Float32Array(count * 3),
  sharpness: new Float32Array(count),
  regionMidi: new Float32Array(count),
  regionSpread: new Float32Array(count),
  attack: new Float32Array(count),
});

// A stable object identity, matching the real useAudioService() (a
// singleton context value) — a fresh `{ spectrogramCache: {...} }` literal
// on every call would make `audioService` change identity on every render,
// spuriously re-running any effect that depends on it. Harmless for a
// one-shot analysis, but it breaks a persistent subscription (mawimbi#539's
// `subscribeToEntry`): each spurious re-run re-reads the (static) mocked
// `getEntry` and clobbers whatever state a later notification had set.
const mockSpectrogramCache = {
  getEntry: mockGetEntry,
  analyse: mockAnalyse,
  restore: mockRestore,
  getMelody: mockGetMelody,
  setMelody: mockSetMelody,
  getRhythm: mockGetRhythm,
  setRhythm: mockSetRhythm,
  extractMelodyInWorker: mockExtractMelodyInWorker,
  extractRhythmInWorker: mockExtractRhythmInWorker,
  getPercepts: mockGetPercepts,
  setPercepts: mockSetPercepts,
  extractPerceptsInWorker: mockExtractPerceptsInWorker,
  analyseToResult: mockAnalyseToResult,
  setEntry: mockSetEntry,
  subscribeToEntry: mockSubscribeToEntry,
  releaseFrames: mockReleaseFrames,
};
const mockAudioServiceValue = { spectrogramCache: mockSpectrogramCache };

vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => mockAudioServiceValue,
}));

const mockRenderTrackOffline = vi.fn();
vi.mock('../../tracks/renderTrackOffline', () => ({
  default: (...args: unknown[]) => mockRenderTrackOffline(...args),
}));

function mockAudioBuffer(): AudioBuffer {
  return {
    numberOfChannels: 1,
    length: 3,
    sampleRate: 44100,
    duration: 3 / 44100,
    getChannelData: vi.fn().mockReturnValue(new Float32Array([0.1, 0.2, 0.3])),
  } as unknown as AudioBuffer;
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
  });
  resetDB();
  vi.clearAllMocks();
  mockSubscribeToEntry.mockReturnValue(() => {});
  // Both background extractions get a stable default resolution here, per
  // test, so no test depends on an implementation another test happened to
  // leave behind (`vi.clearAllMocks()` clears calls but not
  // implementations). This is load-bearing, not tidiness: `loadOrAnalyse`
  // calls `extractAndCacheMelody` *before* `extractAndCacheRhythm`, and an
  // undefined return from the melody mock throws synchronously on `.then`,
  // aborting the rest of `loadOrAnalyse` — so a rhythm test running without
  // a melody default never reaches the code it is testing, and passes only
  // when an earlier test in the same file left a melody resolution behind
  // (code review on PR #577 reproduced exactly that with `-t rhythm`).
  mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);
  mockExtractRhythmInWorker.mockResolvedValue(MOCK_RHYTHM);
  mockGetPercepts.mockReturnValue(undefined);
  mockExtractPerceptsInWorker.mockResolvedValue(percepts(2));
});

describe('toSpectrogramStoreData', () => {
  it('converts Uint8Array frames to ArrayBuffer copies', () => {
    const result = toSpectrogramStoreData('track-1', MOCK_DATA);

    expect(result.trackId).toBe('track-1');
    expect(result.frequencyFrames).toHaveLength(2);
    expect(result.frequencyFrames[0]).toBeInstanceOf(ArrayBuffer);
    expect(result.frequencyFrames[1]).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(result.frequencyFrames[0])).toEqual(
      new Uint8Array([10, 20]),
    );
    expect(new Uint8Array(result.frequencyFrames[1])).toEqual(
      new Uint8Array([30, 40]),
    );
    expect(result.timeResolution).toBe(0.025);
    expect(result.frequencyBinCount).toBe(2);
    expect(result.sampleRate).toBe(44100);
    expect(result.duration).toBe(0.05);
    expect(result.totalFrames).toBe(2);
  });

  it('creates independent copies of frame buffers', () => {
    const result = toSpectrogramStoreData('track-1', MOCK_DATA);

    // Mutating the stored buffer should not affect the original
    new Uint8Array(result.frequencyFrames[0])[0] = 255;
    expect(MOCK_DATA.frequencyFrames[0][0]).toBe(10);
  });
});

describe('fromSpectrogramStoreData', () => {
  it('converts ArrayBuffer frames back to Uint8Arrays', () => {
    const stored: SpectrogramStoreData = {
      trackId: 'track-1',
      frequencyFrames: [
        new Uint8Array([10, 20]).buffer.slice(0),
        new Uint8Array([30, 40]).buffer.slice(0),
      ],
      timeResolution: 0.025,
      frequencyBinCount: 2,
      sampleRate: 44100,
      duration: 0.05,
      totalFrames: 2,
    };

    const result = fromSpectrogramStoreData(stored);

    expect(result.frequencyFrames).toHaveLength(2);
    expect(result.frequencyFrames[0]).toBeInstanceOf(Uint8Array);
    expect(result.frequencyFrames[0]).toEqual(new Uint8Array([10, 20]));
    expect(result.frequencyFrames[1]).toEqual(new Uint8Array([30, 40]));
    expect(result.timeResolution).toBe(0.025);
    expect(result.frequencyBinCount).toBe(2);
    expect(result.sampleRate).toBe(44100);
    expect(result.duration).toBe(0.05);
    expect(result.totalFrames).toBe(2);
  });

  // mawimbi#540 follow-up (code review): rows persisted before this
  // milestone have no `totalFrames` field — must derive it the same way
  // the pre-milestone analysis path computed frame count, not just default
  // to 0 or undefined.
  it('derives totalFrames from duration/timeResolution for legacy rows missing the field', () => {
    const stored: SpectrogramStoreData = {
      trackId: 'track-1',
      frequencyFrames: [
        new Uint8Array([10, 20]).buffer.slice(0),
        new Uint8Array([30, 40]).buffer.slice(0),
      ],
      timeResolution: 0.025,
      frequencyBinCount: 2,
      sampleRate: 44100,
      duration: 0.05,
      // totalFrames omitted — simulates a pre-mawimbi#540 persisted row.
    };

    const result = fromSpectrogramStoreData(stored);

    expect(result.totalFrames).toBe(2);
  });

  it('round-trips through to/from without data loss', () => {
    const stored = toSpectrogramStoreData('track-1', MOCK_DATA);
    const restored = fromSpectrogramStoreData(stored);

    expect(restored.frequencyFrames).toHaveLength(
      MOCK_DATA.frequencyFrames.length,
    );
    for (let i = 0; i < restored.frequencyFrames.length; i++) {
      expect(restored.frequencyFrames[i]).toEqual(MOCK_DATA.frequencyFrames[i]);
    }
    expect(restored.timeResolution).toBe(MOCK_DATA.timeResolution);
    expect(restored.frequencyBinCount).toBe(MOCK_DATA.frequencyBinCount);
    expect(restored.sampleRate).toBe(MOCK_DATA.sampleRate);
    expect(restored.duration).toBe(MOCK_DATA.duration);
    expect(restored.totalFrames).toBe(MOCK_DATA.totalFrames);
  });
});

describe('toMelodyStoreData', () => {
  it('converts MelodyData to MelodyStoreData', () => {
    const result = toMelodyStoreData('track-1', MOCK_MELODY);

    expect(result.trackId).toBe('track-1');
    expect(result.notes).toEqual(MOCK_MELODY.notes);
    expect(result.timeResolution).toBe(0.0029);
  });
});

describe('fromMelodyStoreData', () => {
  it('converts MelodyStoreData back to MelodyData', () => {
    const stored: MelodyStoreData = {
      trackId: 'track-1',
      notes: [{ startTime: 0.1, endTime: 0.5, midiNote: 60, confidence: 0.9 }],
      timeResolution: 0.0029,
    };

    const result = fromMelodyStoreData(stored);

    expect(result.notes).toEqual(stored.notes);
    expect(result.timeResolution).toBe(0.0029);
  });

  it('round-trips through to/from without data loss', () => {
    const stored = toMelodyStoreData('track-1', MOCK_MELODY);
    const restored = fromMelodyStoreData(stored);

    expect(restored.notes).toEqual(MOCK_MELODY.notes);
    expect(restored.timeResolution).toBe(MOCK_MELODY.timeResolution);
  });
});

describe('useSpectrogramCache', () => {
  it('returns undefined when audioBuffer is not available', () => {
    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', undefined, COLOR),
    );

    expect(result.current).toBeUndefined();
  });

  it('returns in-memory cached entry immediately', () => {
    mockGetEntry.mockReturnValue(MOCK_ENTRY);

    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', mockAudioBuffer(), COLOR),
    );

    expect(result.current).toBe(MOCK_ENTRY);
    expect(mockAnalyse).not.toHaveBeenCalled();
    expect(mockRestore).not.toHaveBeenCalled();
    expect(mockSubscribeToEntry).not.toHaveBeenCalled();
  });

  it('subscribes to further updates when the cached entry is still mid-analysis, instead of freezing on the partial snapshot (review fix, mawimbi#539)', () => {
    const partialEntry: TrackSpectrogramEntry = {
      ...MOCK_ENTRY,
      analysisComplete: false,
    };
    mockGetEntry.mockReturnValue(partialEntry);

    let notify: ((entry: TrackSpectrogramEntry) => void) | undefined;
    mockSubscribeToEntry.mockImplementation((_id, callback) => {
      notify = callback;
      return () => {
        notify = undefined;
      };
    });

    // A stable buffer reference matters here (see the effects-hash tests
    // below) — a fresh object every render would change the effect's deps
    // and re-run it, re-reading the static mock and clobbering the state
    // update `notify` produces below.
    const buffer = mockAudioBuffer();
    const { result, unmount } = renderHook(() =>
      useSpectrogramCache('track-1', buffer, COLOR),
    );

    // The partial snapshot is shown immediately, but the hook is now
    // listening for more — it must not have started a second analysis.
    expect(result.current).toBe(partialEntry);
    expect(mockAnalyse).not.toHaveBeenCalled();
    expect(mockSubscribeToEntry).toHaveBeenCalledWith(
      'track-1',
      expect.any(Function),
    );

    const completedEntry: TrackSpectrogramEntry = {
      ...MOCK_ENTRY,
      analysisComplete: true,
    };
    act(() => notify!(completedEntry));

    expect(result.current).toBe(completedEntry);

    unmount();
    expect(notify).toBeUndefined();
  });

  it('restores from IndexedDB when available, skipping analysis', async () => {
    mockGetEntry
      .mockReturnValueOnce(undefined) // initial check: not in memory
      .mockReturnValue(MOCK_ENTRY); // after restore: entry available

    const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
    await saveSpectrogramData(storeData);

    // Melody is missing from IndexedDB — extraction will be triggered
    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', mockAudioBuffer(), COLOR),
    );

    await waitFor(() => {
      expect(result.current).toBe(MOCK_ENTRY);
    });

    expect(mockRestore).toHaveBeenCalledWith(
      'track-1',
      expect.objectContaining({
        frequencyBinCount: 2,
        timeResolution: 0.025,
        sampleRate: 44100,
        duration: 0.05,
      }),
      COLOR,
      DRY_HASH,
    );
    expect(mockAnalyse).not.toHaveBeenCalled();
  });

  // mawimbi#540 (spec 006 M3) — a restored entry was already persisted
  // (that's where it was just loaded from), so its raw frames release
  // immediately rather than waiting on a save that isn't going to happen.
  it('releases raw frames immediately after restoring from IndexedDB', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

    const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
    await saveSpectrogramData(storeData);
    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    renderHook(() => useSpectrogramCache('track-1', mockAudioBuffer(), COLOR));

    await waitFor(() => {
      expect(mockReleaseFrames).toHaveBeenCalledWith('track-1');
    });
  });

  it('runs analysis and saves to IndexedDB when no cached data exists', async () => {
    mockGetEntry
      .mockReturnValueOnce(undefined) // initial check
      .mockReturnValue(MOCK_ENTRY); // after analyse

    mockAnalyse.mockResolvedValue(undefined);
    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    const buffer = mockAudioBuffer();
    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', buffer, COLOR),
    );

    // Content equality, not reference: once background melody extraction
    // resolves, its callback commits `{ ...updated }` (a fresh object, so
    // the melody-only change still triggers a re-render) rather than the
    // literal `MOCK_ENTRY` reference this test's own mock returns.
    await waitFor(() => {
      expect(result.current).toEqual(MOCK_ENTRY);
    });

    expect(mockAnalyse).toHaveBeenCalledWith(
      'track-1',
      buffer,
      COLOR,
      DRY_HASH,
      expect.any(Function),
    );

    // Verify spectrogram data was saved to IndexedDB
    const stored = await loadSpectrogramData('track-1');
    expect(stored).not.toBeNull();
    expect(stored!.trackId).toBe('track-1');
    expect(stored!.timeResolution).toBe(0.025);

    // mawimbi#540 (spec 006 M3) — raw frames release once the fresh
    // analysis is persisted.
    await waitFor(() => {
      expect(mockReleaseFrames).toHaveBeenCalledWith('track-1');
    });
  });

  // Code review finding (mawimbi#540 follow-up): an IndexedDB write failure
  // must not permanently strand a track's raw frames in memory — release
  // still has to run, just logged instead of silently swallowed.
  it('releases frames even when persisting to IndexedDB fails', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);
    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    const saveSpy = vi
      .spyOn(
        await import('../../project/ProjectStorageService'),
        'saveSpectrogramData',
      )
      .mockRejectedValueOnce(new Error('quota exceeded'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockReleaseFrames).toHaveBeenCalledWith('track-1');
    });
    expect(warnSpy).toHaveBeenCalled();

    saveSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('restores melody from IndexedDB alongside spectrogram', async () => {
    mockGetEntry
      .mockReturnValueOnce(undefined)
      .mockReturnValue(MOCK_ENTRY_WITH_MELODY);

    const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
    await saveSpectrogramData(storeData);
    const melodyStore = toMelodyStoreData('track-1', MOCK_MELODY);
    await saveMelodyData(melodyStore);

    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', mockAudioBuffer(), COLOR),
    );

    await waitFor(() => {
      expect(result.current).toBe(MOCK_ENTRY_WITH_MELODY);
    });

    expect(mockSetMelody).toHaveBeenCalledWith(
      'track-1',
      expect.objectContaining({
        timeResolution: 0.0029,
        notes: expect.arrayContaining([
          expect.objectContaining({ midiNote: 60 }),
        ]),
      }),
    );
  });

  it('runs melody extraction after spectrogram analysis', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

    mockAnalyse.mockResolvedValue(undefined);
    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockExtractMelodyInWorker).toHaveBeenCalledWith(buffer);
    });

    await waitFor(() => {
      expect(mockSetMelody).toHaveBeenCalledWith('track-1', MOCK_MELODY);
    });

    // Verify melody data was saved to IndexedDB
    const stored = await loadMelodyData('track-1');
    expect(stored).not.toBeNull();
    expect(stored!.trackId).toBe('track-1');
    expect(stored!.timeResolution).toBe(0.0029);
  });

  // Code review finding (mawimbi#540 follow-up): a track deleted while
  // melody extraction is still in flight must not get a fresh orphaned
  // `melodies` row written after useDeleteTrackAudio's cleanup already ran.
  // invalidate(trackId) removing the cache entry doubles as the "track is
  // still part of the project" signal extractAndCacheMelody now checks.
  it('does not save melody data for a track deleted mid-extraction', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);

    let resolveMelody!: (melody: MelodyData) => void;
    mockExtractMelodyInWorker.mockReturnValue(
      new Promise<MelodyData>((resolve) => {
        resolveMelody = resolve;
      }),
    );

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockExtractMelodyInWorker).toHaveBeenCalledWith(buffer);
    });

    // Simulate the track being deleted (useDeleteTrackAudio's
    // spectrogramCache.invalidate) while extraction is still pending.
    mockGetEntry.mockReturnValue(undefined);
    resolveMelody(MOCK_MELODY);

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockSetMelody).not.toHaveBeenCalled();
    const stored = await loadMelodyData('track-1');
    expect(stored).toBeNull();
  });

  it('runs melody extraction when spectrogram is in IndexedDB but melody is not', async () => {
    mockGetEntry
      .mockReturnValueOnce(undefined) // initial check: not in memory
      .mockReturnValue(MOCK_ENTRY); // after restore

    // Only spectrogram is in IndexedDB — no melody data
    const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
    await saveSpectrogramData(storeData);

    mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    // Should still trigger melody extraction even though spectrogram was cached
    await waitFor(() => {
      expect(mockExtractMelodyInWorker).toHaveBeenCalledWith(buffer);
    });

    await waitFor(() => {
      expect(mockSetMelody).toHaveBeenCalledWith('track-1', MOCK_MELODY);
    });

    // Verify melody data was saved to IndexedDB
    const stored = await loadMelodyData('track-1');
    expect(stored).not.toBeNull();
    expect(stored!.trackId).toBe('track-1');
  });

  // Same finding as the rhythm case below (code review on PR #577), applied
  // to melody: the two rows are written separately, and the megabyte-scale
  // spectrogram write is far likelier to fail (quota) than the kilobyte
  // melody one. Reading the stored melody only on the restore branch
  // discarded a good row and re-ran Basic Pitch on every load, forever.
  it('restores melody from IndexedDB even when the spectrogram row is missing', async () => {
    mockGetEntry
      .mockReturnValueOnce(undefined)
      .mockReturnValue(MOCK_ENTRY_WITH_MELODY);
    mockAnalyse.mockResolvedValue(undefined);

    // Melody persisted; spectrogram did not.
    await saveMelodyData(toMelodyStoreData('track-1', MOCK_MELODY));

    renderHook(() => useSpectrogramCache('track-1', mockAudioBuffer(), COLOR));

    await waitFor(() => {
      expect(mockSetMelody).toHaveBeenCalledWith('track-1', MOCK_MELODY);
    });
    expect(mockExtractMelodyInWorker).not.toHaveBeenCalled();
    // The spectrogram itself is still re-analysed — only the melody is
    // spared.
    expect(mockAnalyse).toHaveBeenCalled();
  });

  // --- Rhythm (spec 008 milestone 2, #568) -------------------------------
  //
  // Rhythm mirrors melody's lifecycle exactly: extract on fresh analysis,
  // restore from IndexedDB when present, re-extract when the row is missing
  // (page closed mid-extraction, or a failed write), and never write back
  // for a track that was deleted while the worker was still running.

  it('saves rhythm data to IndexedDB after a fresh analysis', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);
    mockExtractRhythmInWorker.mockResolvedValue(MOCK_RHYTHM);

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockSetRhythm).toHaveBeenCalledWith('track-1', MOCK_RHYTHM);
    });

    await waitFor(async () => {
      expect(await loadRhythmData('track-1')).not.toBeNull();
    });
    const stored = await loadRhythmData('track-1');
    expect(stored).toEqual({ trackId: 'track-1', ...MOCK_RHYTHM });
  });

  it('restores rhythm from IndexedDB instead of re-extracting it', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

    await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
    await saveMelodyData(toMelodyStoreData('track-1', MOCK_MELODY));
    await saveRhythmData(toRhythmStoreData('track-1', MOCK_RHYTHM));

    renderHook(() => useSpectrogramCache('track-1', mockAudioBuffer(), COLOR));

    await waitFor(() => {
      expect(mockSetRhythm).toHaveBeenCalledWith('track-1', MOCK_RHYTHM);
    });
    expect(mockExtractRhythmInWorker).not.toHaveBeenCalled();
  });

  // Code review finding (PR #577): the two rows are written separately, and
  // the megabyte-scale spectrogram write is far likelier to fail (quota)
  // than the kilobyte rhythm one. Reading the stored rhythm only on the
  // restore branch discarded a good row and re-ran the multi-second essentia
  // pass on every load, forever.
  it('restores rhythm from IndexedDB even when the spectrogram row is missing', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);

    // Rhythm persisted; spectrogram did not.
    await saveRhythmData(toRhythmStoreData('track-1', MOCK_RHYTHM));

    renderHook(() => useSpectrogramCache('track-1', mockAudioBuffer(), COLOR));

    await waitFor(() => {
      expect(mockSetRhythm).toHaveBeenCalledWith('track-1', MOCK_RHYTHM);
    });
    expect(mockExtractRhythmInWorker).not.toHaveBeenCalled();
    // The spectrogram itself is still re-analysed — only the rhythm is
    // spared.
    expect(mockAnalyse).toHaveBeenCalled();
  });

  // `/code-review` on PR #579: `setRhythm` mutates the cached entry in
  // place, so the no-spectrogram branch — which has already handed React
  // that object, and whose melody restore then snapshots a clone of it —
  // needs its own `refreshEntry()` after restoring rhythm. The spectrogram
  // write must not be what papers this over: it is fire-and-forget, and on
  // this very path it is the write that just failed (quota) and left no
  // spectrogram row behind. Pinned with a never-settling save so the
  // re-sync in its `.then` can't mask a missing refresh.
  it('surfaces a restored rhythm in the returned entry without waiting on the spectrogram write', async () => {
    const liveEntry: TrackSpectrogramEntry = {
      data: MOCK_DATA,
      tiles: [],
      analysisComplete: true,
    };
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(liveEntry);
    mockAnalyse.mockResolvedValue(undefined);
    mockSetRhythm.mockImplementationOnce((_trackId, rhythm: RhythmData) => {
      liveEntry.rhythm = rhythm;
    });

    const saveSpy = vi
      .spyOn(
        await import('../../project/ProjectStorageService'),
        'saveSpectrogramData',
      )
      .mockReturnValueOnce(new Promise<void>(() => {}));

    // Both small rows survived; the spectrogram row did not.
    await saveMelodyData(toMelodyStoreData('track-1', MOCK_MELODY));
    await saveRhythmData(toRhythmStoreData('track-1', MOCK_RHYTHM));

    // Hoisted, unlike most tests in this file: an inline `mockAudioBuffer()`
    // is a new object identity on every render, so each state update
    // re-runs the effect, and its in-memory-cache branch hands React the
    // live (already-mutated) entry — masking exactly the missing refresh
    // this test pins.
    const buffer = mockAudioBuffer();
    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', buffer, COLOR),
    );

    // Positive precondition: without it the assertion below stays green
    // when the restore path never ran at all.
    await waitFor(() => {
      expect(mockSetRhythm).toHaveBeenCalledWith('track-1', MOCK_RHYTHM);
    });
    await waitFor(() => {
      expect(result.current?.rhythm).toEqual(MOCK_RHYTHM);
    });

    saveSpy.mockRestore();
  });

  it('runs rhythm extraction when the spectrogram is in IndexedDB but the rhythm is not', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

    // Only the spectrogram is stored — the rhythm row is missing, as it
    // would be if the page closed before extraction finished.
    await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
    mockExtractRhythmInWorker.mockResolvedValue(MOCK_RHYTHM);

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockExtractRhythmInWorker).toHaveBeenCalledWith(buffer);
    });
    await waitFor(async () => {
      expect(await loadRhythmData('track-1')).not.toBeNull();
    });
  });

  // Same shape as the melody guard above (mawimbi#540 follow-up): a track
  // deleted while extraction is in flight must not get a fresh orphaned
  // `rhythms` row written after useDeleteTrackAudio's cleanup already ran.
  it('does not save rhythm data for a track deleted mid-extraction', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);

    let resolveRhythm!: (rhythm: RhythmData) => void;
    mockExtractRhythmInWorker.mockReturnValue(
      new Promise<RhythmData>((resolve) => {
        resolveRhythm = resolve;
      }),
    );

    const buffer = mockAudioBuffer();
    renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

    await waitFor(() => {
      expect(mockExtractRhythmInWorker).toHaveBeenCalledWith(buffer);
    });

    // Simulate the track being deleted (useDeleteTrackAudio's
    // spectrogramCache.invalidate) while extraction is still pending.
    mockGetEntry.mockReturnValue(undefined);
    resolveRhythm(MOCK_RHYTHM);

    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockSetRhythm).not.toHaveBeenCalled();
    expect(await loadRhythmData('track-1')).toBeNull();
  });

  it('does not fail when rhythm extraction errors', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
    mockAnalyse.mockResolvedValue(undefined);
    mockExtractRhythmInWorker.mockRejectedValue(
      new Error('essentia.js unavailable'),
    );

    const buffer = mockAudioBuffer();
    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', buffer, COLOR),
    );

    await waitFor(() => {
      expect(result.current).toBe(MOCK_ENTRY);
    });
    // Positive precondition first: without it, every assertion below stays
    // green when extraction never ran at all (code review on PR #577).
    expect(mockExtractRhythmInWorker).toHaveBeenCalledWith(buffer);
    expect(mockSetRhythm).not.toHaveBeenCalled();
    expect(await loadRhythmData('track-1')).toBeNull();
  });

  it('does not fail when melody extraction errors', async () => {
    mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

    mockAnalyse.mockResolvedValue(undefined);
    mockExtractMelodyInWorker.mockRejectedValue(
      new Error('essentia.js unavailable'),
    );

    const buffer = mockAudioBuffer();
    const { result } = renderHook(() =>
      useSpectrogramCache('track-1', buffer, COLOR),
    );

    await waitFor(() => {
      expect(result.current).toBe(MOCK_ENTRY);
    });

    // Melody extraction failed but spectrogram still works
    expect(mockSetMelody).not.toHaveBeenCalled();
  });

  describe('percepts (spec 010 M2)', () => {
    const restoredEntry = { ...MOCK_ENTRY, effectsParamsHash: DRY_HASH };

    it('saves what a fresh analysis put on the entry, without a second CQT', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);
      mockGetPercepts.mockReturnValue(percepts(5));
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

      await waitFor(async () => {
        const stored = await loadPerceptsData('track-1');
        expect(stored?.features.count).toBe(5);
        expect(stored?.effectsParamsHash).toBe(DRY_HASH);
      });
      expect(mockExtractPerceptsInWorker).not.toHaveBeenCalled();
    });

    it('restores a stored row instead of extracting', async () => {
      mockGetEntry
        .mockReturnValueOnce(undefined)
        .mockReturnValue(restoredEntry);
      await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
      await savePerceptsData({
        trackId: 'track-1',
        features: percepts(4),
        effectsParamsHash: DRY_HASH,
      });
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

      await waitFor(() => {
        expect(mockSetPercepts).toHaveBeenCalledWith(
          'track-1',
          expect.objectContaining({ hop: 0.025, count: 4 }),
        );
      });
      expect(mockExtractPerceptsInWorker).not.toHaveBeenCalled();
    });

    it('extracts and saves for a track stored before percepts were kept', async () => {
      mockGetEntry
        .mockReturnValueOnce(undefined)
        .mockReturnValue(restoredEntry);
      await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

      await waitFor(async () => {
        expect(await loadPerceptsData('track-1')).not.toBeNull();
      });
      expect(mockExtractPerceptsInWorker).toHaveBeenCalledWith(buffer);
      expect(mockSetPercepts).toHaveBeenCalledWith('track-1', percepts(2));
    });

    it('extracts again when the stored row was made with other effects', async () => {
      mockGetEntry
        .mockReturnValueOnce(undefined)
        .mockReturnValue(restoredEntry);
      await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
      await savePerceptsData({
        trackId: 'track-1',
        features: percepts(4),
        effectsParamsHash: SPACE_50_HASH,
      });
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));

      await waitFor(() => {
        expect(mockSetPercepts).toHaveBeenCalledWith('track-1', percepts(2));
      });
    });

    it('does not save for a track deleted mid-extraction', async () => {
      mockGetEntry
        .mockReturnValueOnce(undefined)
        .mockReturnValue(restoredEntry);
      await saveSpectrogramData(toSpectrogramStoreData('track-1', MOCK_DATA));
      let finish!: (value: PerceptualFeatures) => void;
      mockExtractPerceptsInWorker.mockReturnValue(
        new Promise((resolve) => (finish = resolve)),
      );
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR));
      await waitFor(() =>
        expect(mockExtractPerceptsInWorker).toHaveBeenCalled(),
      );
      mockGetEntry.mockReturnValue(undefined);
      await act(async () => finish(percepts(2)));

      expect(mockSetPercepts).not.toHaveBeenCalled();
      expect(await loadPerceptsData('track-1')).toBeNull();
    });
  });

  describe('effects params hash (spec 004 M6)', () => {
    it('restores from IndexedDB without re-analysis when the stored hash matches the current effects', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      storeData.effectsParamsHash = SPACE_50_HASH;
      await saveSpectrogramData(storeData);
      mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

      // A stable buffer reference matters here, not just style: the real
      // Spectrogram.tsx passes the same cached AudioBuffer across
      // re-renders, and the hook's effect deps rely on that stability —
      // a fresh object per render would re-fire the effect and, since the
      // in-memory cache now returns a hash-less entry, incorrectly take
      // the live-refresh branch on the second pass.
      const buffer = mockAudioBuffer();
      const { result } = renderHook(() =>
        useSpectrogramCache('track-1', buffer, COLOR, SPACE_50),
      );

      await waitFor(() => {
        expect(result.current).toEqual(MOCK_ENTRY);
      });

      expect(mockRestore).toHaveBeenCalledWith(
        'track-1',
        expect.objectContaining({ frequencyBinCount: 2 }),
        COLOR,
        SPACE_50_HASH,
      );
      expect(mockRenderTrackOffline).not.toHaveBeenCalled();
      expect(mockAnalyse).not.toHaveBeenCalled();
    });

    it('renders and re-analyses once on load when the stored hash is stale against the current effects', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      // Persisted spectrogram was rendered dry; the track's committed
      // effects have since changed (e.g. reload happened mid-debounce).
      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      await saveSpectrogramData(storeData);

      const renderedBuffer = mockAudioBuffer();
      mockRenderTrackOffline.mockResolvedValue(renderedBuffer);
      mockAnalyse.mockResolvedValue(undefined);
      mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

      const dryBuffer = mockAudioBuffer();
      const { result } = renderHook(() =>
        useSpectrogramCache('track-1', dryBuffer, COLOR, SPACE_50),
      );

      await waitFor(() => {
        expect(result.current).toEqual(MOCK_ENTRY);
      });

      expect(mockRenderTrackOffline).toHaveBeenCalledWith(
        dryBuffer,
        SPACE_50,
        null,
      );
      expect(mockAnalyse).toHaveBeenCalledWith(
        'track-1',
        renderedBuffer,
        COLOR,
        SPACE_50_HASH,
        expect.any(Function),
      );
      expect(mockRestore).not.toHaveBeenCalled();

      const stored = await loadSpectrogramData('track-1');
      expect(stored!.effectsParamsHash).toBe(SPACE_50_HASH);
    });

    it('renders through the current effects for the very first analysis when no cached data exists at all and effects are already non-default', async () => {
      // Regression: a commit can land while the mount-time dry analysis of
      // a freshly-uploaded track is still in flight (a long track's CQT
      // pass takes real time). The aborted-and-restarted effect then hits
      // this "nothing cached anywhere" branch with non-default effects —
      // it must not assume dry just because no prior entry exists.
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      const renderedBuffer = mockAudioBuffer();
      mockRenderTrackOffline.mockResolvedValue(renderedBuffer);
      mockAnalyse.mockResolvedValue(undefined);
      mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

      const dryBuffer = mockAudioBuffer();
      renderHook(() =>
        useSpectrogramCache('track-1', dryBuffer, COLOR, SPACE_50),
      );

      await waitFor(async () => {
        const stored = await loadSpectrogramData('track-1');
        expect(stored).not.toBeNull();
      });

      expect(mockRenderTrackOffline).toHaveBeenCalledWith(
        dryBuffer,
        SPACE_50,
        null,
      );
      expect(mockAnalyse).toHaveBeenCalledWith(
        'track-1',
        renderedBuffer,
        COLOR,
        SPACE_50_HASH,
        expect.any(Function),
      );

      const stored = await loadSpectrogramData('track-1');
      expect(stored!.effectsParamsHash).toBe(SPACE_50_HASH);
    });

    it('treats a missing stored hash as dry, matching default (all-bypass) effects', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      // Legacy entry, saved before spec 004 M6 shipped — no hash at all.
      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      await saveSpectrogramData(storeData);
      mockExtractMelodyInWorker.mockResolvedValue(MOCK_MELODY);

      const buffer = mockAudioBuffer();
      const { result } = renderHook(() =>
        useSpectrogramCache('track-1', buffer, COLOR),
      );

      await waitFor(() => {
        expect(result.current).toEqual(MOCK_ENTRY);
      });

      expect(mockRestore).toHaveBeenCalledWith(
        'track-1',
        expect.objectContaining({ frequencyBinCount: 2 }),
        COLOR,
        DRY_HASH,
      );
      expect(mockRenderTrackOffline).not.toHaveBeenCalled();
    });

    // Spec 007 milestone 2 (#558) — the legacy-hash migration. Every
    // spectrogram persisted before Crush joined EFFECT_ORDER carries a
    // three-field hash; a project loaded under the wider format must still
    // recognize it as current, or every track in every existing project
    // re-renders and re-analyses on first load, silently, for no visual
    // change. The stored *effects object* is equally legacy-shaped (no
    // `crush` key at all), so both halves of the comparison are exercised
    // here, exactly as an existing project would present them.
    it('restores a pre-crush project without re-analysis: the legacy three-field hash matches the defaults-extended current one', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      storeData.effectsParamsHash = LEGACY_DRY_HASH;
      await saveSpectrogramData(storeData);

      const legacyEffects = { space: 0, echo: 0, tone: 0 } as EffectAmounts;
      const buffer = mockAudioBuffer();
      const { result } = renderHook(() =>
        useSpectrogramCache('track-1', buffer, COLOR, legacyEffects),
      );

      await waitFor(() => {
        expect(result.current).toEqual(MOCK_ENTRY);
      });

      // Restored under the *normalized* hash, so a later in-memory
      // comparison against the current format matches too — otherwise the
      // re-analysis is merely deferred to the next mount.
      expect(mockRestore).toHaveBeenCalledWith(
        'track-1',
        expect.objectContaining({ frequencyBinCount: 2 }),
        COLOR,
        DRY_HASH,
      );
      expect(mockRenderTrackOffline).not.toHaveBeenCalled();
      expect(mockAnalyse).not.toHaveBeenCalled();
    });

    // The same migration, one format later: spec 007 M4 (#560) widened the
    // hash again with the echo's delay time, so a project saved between
    // #558 and #560 carries a four-field hash. Both legacy shapes have to
    // normalize, not just the most recent one.
    it('restores a pre-echo-sync project without re-analysis: the four-field hash matches the current one', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      storeData.effectsParamsHash = LEGACY_CRUSH_ERA_DRY_HASH;
      await saveSpectrogramData(storeData);

      const buffer = mockAudioBuffer();
      const { result } = renderHook(() =>
        useSpectrogramCache('track-1', buffer, COLOR),
      );

      await waitFor(() => {
        expect(result.current).toEqual(MOCK_ENTRY);
      });

      expect(mockRestore).toHaveBeenCalledWith(
        'track-1',
        expect.objectContaining({ frequencyBinCount: 2 }),
        COLOR,
        DRY_HASH,
      );
      expect(mockRenderTrackOffline).not.toHaveBeenCalled();
      expect(mockAnalyse).not.toHaveBeenCalled();
    });

    it('still re-analyses when a legacy hash is stale against a non-default newer macro', async () => {
      mockGetEntry.mockReturnValueOnce(undefined).mockReturnValue(MOCK_ENTRY);

      const storeData = toSpectrogramStoreData('track-1', MOCK_DATA);
      storeData.effectsParamsHash = LEGACY_DRY_HASH;
      await saveSpectrogramData(storeData);

      const renderedBuffer = mockAudioBuffer();
      mockRenderTrackOffline.mockResolvedValue(renderedBuffer);
      mockAnalyse.mockResolvedValue(undefined);

      const crushed: EffectAmounts = {
        crush: 80,
        space: 0,
        echo: 0,
        tone: 0,
      };
      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR, crushed));

      await waitFor(() => {
        expect(mockRenderTrackOffline).toHaveBeenCalledWith(
          buffer,
          crushed,
          null,
        );
      });
      expect(mockRestore).not.toHaveBeenCalled();
    });

    it('schedules a debounced refresh when an in-memory cached entry has a different effects hash than the current commit', async () => {
      mockGetEntry.mockReturnValue({
        ...MOCK_ENTRY,
        effectsParamsHash: DRY_HASH,
      });
      mockRenderTrackOffline.mockResolvedValue(mockAudioBuffer());
      const heard = percepts(3);
      mockAnalyseToResult.mockResolvedValue({
        data: MOCK_DATA,
        tiles: [],
        percepts: heard,
      });

      const buffer = mockAudioBuffer();
      renderHook(() => useSpectrogramCache('track-1', buffer, COLOR, SPACE_50));

      await waitFor(
        () => {
          expect(mockRenderTrackOffline).toHaveBeenCalledWith(
            buffer,
            SPACE_50,
            null,
          );
        },
        { timeout: 2000 },
      );
      await waitFor(() => {
        expect(mockSetEntry).toHaveBeenCalledWith(
          'track-1',
          MOCK_DATA,
          [],
          SPACE_50_HASH,
          undefined,
          true,
          heard,
        );
      });
      // The commit replaces the stored percepts too, under the new hash.
      await waitFor(async () => {
        const stored = await loadPerceptsData('track-1');
        expect(stored?.features.count).toBe(3);
        expect(stored?.effectsParamsHash).toBe(SPACE_50_HASH);
      });
    });

    it('does not schedule a refresh when the in-memory cached entry already matches the current commit', () => {
      mockGetEntry.mockReturnValue({
        ...MOCK_ENTRY,
        effectsParamsHash: SPACE_50_HASH,
      });

      renderHook(() =>
        useSpectrogramCache('track-1', mockAudioBuffer(), COLOR, SPACE_50),
      );

      expect(mockRenderTrackOffline).not.toHaveBeenCalled();
    });
  });
});
