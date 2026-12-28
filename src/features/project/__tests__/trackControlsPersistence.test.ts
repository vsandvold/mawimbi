import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, beforeEach } from 'vitest';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { hashEffectAmounts } from '../../tracks/EffectsChain';
import { type Track } from '../../tracks/types';
import {
  loadProject,
  loadPerceptsData,
  resetDB,
  saveProject,
  savePerceptsData,
  type StoredProject,
} from '../../storage/ProjectStorageService';

const features = {} as PerceptualFeatures;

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

function createStoredProject(
  overrides: Partial<StoredProject> = {},
): StoredProject {
  return {
    id: 'project-1',
    title: 'Test Project',
    tracks: [createTrack()],
    nextColorId: 0,
    nextIndex: 1,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
  });
  resetDB();
});

describe('effect settings persistence (spec 004 M5)', () => {
  it("round-trips a track's effect params through project save/load", async () => {
    const effects = { crush: 10, space: 25, echo: 50, tone: 75 };
    const stored = createStoredProject({
      tracks: [createTrack({ effects })],
    });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].effects).toEqual(effects);
  });

  it('leaves tracks with no effects set as undefined', async () => {
    const stored = createStoredProject({ tracks: [createTrack()] });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].effects).toBeUndefined();
  });

  it('round-trips the effects params hash of the percepts', async () => {
    const effects = { crush: 0, space: 100, echo: 0, tone: 0 };
    const hash = hashEffectAmounts(effects);
    await savePerceptsData({
      trackId: 'track-1',
      features,
      effectsParamsHash: hash,
    });
    const loaded = await loadPerceptsData('track-1');

    expect(loaded!.effectsParamsHash).toBe(hash);
    // The hash restored from storage still matches a fresh computation from
    // the same amounts — this is the staleness check that runs on load.
    expect(loaded!.effectsParamsHash).toBe(hashEffectAmounts(effects));
  });

  it('detects staleness when the current amounts hash differs from storage', async () => {
    const storedHash = hashEffectAmounts({
      crush: 0,
      space: 100,
      echo: 0,
      tone: 0,
    });
    await savePerceptsData({
      trackId: 'track-1',
      features,
      effectsParamsHash: storedHash,
    });

    const loaded = await loadPerceptsData('track-1');
    const currentHash = hashEffectAmounts({
      crush: 0,
      space: 50,
      echo: 0,
      tone: 0,
    });

    expect(loaded!.effectsParamsHash).not.toBe(currentHash);
  });
});

describe('echo sync persistence (spec 007 M4, #560)', () => {
  it("round-trips a track's echo subdivision through project save/load", async () => {
    const stored = createStoredProject({
      tracks: [createTrack({ echoSync: 'dottedEighth' })],
    });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].echoSync).toBe('dottedEighth');
  });

  // What persists is the subdivision, never a delay time: the seconds are
  // derived from the track's tempo estimate at play/render time, so a
  // re-estimate moves the echo with the BPM the drawer shows.
  it('persists the subdivision alongside the tempo it will be resolved against', async () => {
    const tempo = { bpm: 119.84, confidence: 3.77 };
    const stored = createStoredProject({
      tracks: [createTrack({ echoSync: 'quarter', tempo })],
    });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0]).toMatchObject({ echoSync: 'quarter', tempo });
  });

  it('leaves an unsynced track undefined rather than storing a default', async () => {
    await saveProject(createStoredProject());
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].echoSync).toBeUndefined();
  });

  it("round-trips a synced track's params hash and detects a tempo re-estimate as stale", async () => {
    const effects = { crush: 0, space: 0, echo: 60, tone: 0 };
    const hash = hashEffectAmounts(effects, {
      subdivision: 'quarter',
      bpm: 120,
    });
    await savePerceptsData({
      trackId: 'track-1',
      features,
      effectsParamsHash: hash,
    });

    const loaded = await loadPerceptsData('track-1');

    expect(loaded!.effectsParamsHash).toBe(hash);
    expect(loaded!.effectsParamsHash).not.toBe(
      hashEffectAmounts(effects, { subdivision: 'quarter', bpm: 90 }),
    );
  });
});

describe('volume/mute/solo persistence (follow-up to spec 004 M5)', () => {
  it("round-trips a track's volume/mute/solo through project save/load", async () => {
    const stored = createStoredProject({
      tracks: [createTrack({ volume: 42, mute: true, solo: false })],
    });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].volume).toBe(42);
    expect(loaded!.tracks[0].mute).toBe(true);
    expect(loaded!.tracks[0].solo).toBe(false);
  });

  it('leaves tracks with no volume/mute/solo set as undefined (pre-existing data)', async () => {
    const stored = createStoredProject({ tracks: [createTrack()] });

    await saveProject(stored);
    const loaded = await loadProject('project-1');

    expect(loaded!.tracks[0].volume).toBeUndefined();
    expect(loaded!.tracks[0].mute).toBeUndefined();
    expect(loaded!.tracks[0].solo).toBeUndefined();
  });
});
