/**
 * Writes a song to the storage that was never recorded: only what the analysis
 * would have found in it, so a test knows every moment of the picture, and ten
 * minutes take no longer than ten seconds. It cannot be heard.
 */
import { readFileSync } from 'fs';
import type { Page } from '@playwright/test';
import type { PerceptualFeatures } from '../../src/features/analysis/perceptualFeatures';
import type { Track } from '../../src/features/tracks/types';
import type { SeedNote } from './seedAnalysis';
import { makeWavFixture } from './makeWavFixture';

type Instrument = Track['instrument'];
type SeededTrack = {
  percepts: PerceptualFeatures;
  notes?: SeedNote[];
  instrument?: Instrument;
};
/** Without any label, the silence would be classified. */
const ANY_INSTRUMENT: Instrument = 'guitar';

/** Leaves the page at home. The project is `/project/<id>`. */
export async function seedSong(
  page: Page,
  id: string,
  tracks: SeededTrack[],
): Promise<void> {
  const silence = makeWavFixture([{ kind: 'silence', seconds: 1 }]);
  await page.goto('/');
  // One at a time, because ten minutes of a track are megabytes.
  for (const [index, { percepts, notes = [] }] of tracks.entries()) {
    await page.evaluate(saveTrack, {
      trackId: `${id}-${index}`,
      audio: readFileSync(silence).toString('base64'),
      fields: Object.entries(percepts).map(([key, value]) =>
        value instanceof Float32Array
          ? { key, base64: Buffer.from(value.buffer).toString('base64') }
          : { key, value },
      ),
      notes: notes.map(({ midi, start, seconds }) => ({
        midiNote: midi,
        startTime: start,
        endTime: start + seconds,
        confidence: 1,
      })),
    });
  }
  await page.evaluate(saveProject, {
    id,
    tracks: tracks.map(({ percepts, instrument = ANY_INSTRUMENT }) => ({
      duration: percepts.count * percepts.hop,
      instrument,
    })),
  });
}

async function saveTrack(track: {
  trackId: string;
  audio: string;
  fields: { key: string; value?: number; base64?: string }[];
  notes: {
    midiNote: number;
    startTime: number;
    endTime: number;
    confidence: number;
  }[];
}): Promise<void> {
  const storagePath = '/src/features/storage/ProjectStorageService.ts';
  const storage: typeof import('../../src/features/storage/ProjectStorageService') =
    await import(/* @vite-ignore */ storagePath);
  const effectsPath = '/src/features/tracks/EffectsChain.ts';
  const effects: typeof import('../../src/features/tracks/EffectsChain') =
    await import(/* @vite-ignore */ effectsPath);
  const bytesOf = (base64: string) =>
    Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;

  const { trackId, audio, fields, notes } = track;
  await storage.saveAudioData(trackId, bytesOf(audio));
  await storage.saveRhythmData({
    trackId,
    bpm: 120,
    confidence: 0,
    ticks: [],
    onsets: [],
  });
  await storage.saveMelodyData({ trackId, timeResolution: 0.01, notes });
  await storage.savePerceptsData({
    trackId,
    effectsParamsHash: effects.hashEffectAmounts(
      effects.DEFAULT_EFFECT_AMOUNTS,
    ),
    features: Object.fromEntries(
      fields.map(({ key, value, base64 }) => [
        key,
        base64 === undefined ? value : new Float32Array(bytesOf(base64)),
      ]),
    ) as PerceptualFeatures,
  });
}

async function saveProject(song: {
  id: string;
  tracks: Pick<Track, 'duration' | 'instrument'>[];
}): Promise<void> {
  const storagePath = '/src/features/storage/ProjectStorageService.ts';
  const storage: typeof import('../../src/features/storage/ProjectStorageService') =
    await import(/* @vite-ignore */ storagePath);
  const { id, tracks } = song;
  await storage.saveProject({
    id,
    title: id,
    tracks: tracks.map((track, index) => ({
      ...track,
      trackId: `${id}-${index}`,
      color: { r: 240 - 90 * index, g: 80 + 60 * index, b: 60 + 90 * index },
      fileName: `part ${index}.wav`,
      index,
      startTime: 0,
    })),
    nextColorId: tracks.length,
    nextIndex: tracks.length,
    createdAt: 0,
    updatedAt: 0,
  });
}
