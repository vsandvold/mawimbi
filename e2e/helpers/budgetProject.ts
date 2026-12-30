/**
 * The test load of spec 010's performance budget: eight tracks, two of them
 * with chords. It is written straight to the storage, so opening it restores
 * a project and analyses nothing. Sound and analysis can differ in length: an
 * hour of eight tracks would not fit in memory, and nothing draws from it.
 */
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { expectStringMode, readStage } from './stringMode';

const PROJECT_ID = 'budget';
const TRACKS = 8;
const TRACKS_WITH_CHORDS = 2;
const RESTORE_TIMEOUT_MS = 60_000;
export const BUDGET_PROJECT = `/project/${PROJECT_ID}`;

type Load = {
  audioSeconds: number;
  analysedSeconds: number;
  /** How much was edited, in each track. */
  edited?: { notes: number; clips: number };
  /** Of each track, and of the mix (spec 015). */
  fades?: number;
};

/** Leaves the page on the home page, with the project in the list. */
export async function seedBudgetProject(page: Page, load: Load): Promise<void> {
  await page.goto('/');
  await page.evaluate(writeProject, {
    ...load,
    id: PROJECT_ID,
    tracks: TRACKS,
    tracksWithChords: TRACKS_WITH_CHORDS,
  });
}

/** Waits until every track shows what was analysed. */
export async function waitForBudgetLines(
  page: Page,
  { analysedSeconds }: Load,
): Promise<void> {
  await expectStringMode(page);
  const frames = analysedSeconds / 0.025;
  await expect
    .poll(
      async () => {
        const { layers } = await readStage(page);
        const lanes = new Set(
          layers.filter((l) => l.frames === frames).map(({ lane }) => lane),
        );
        return lanes.size;
      },
      { timeout: RESTORE_TIMEOUT_MS },
    )
    .toBe(TRACKS);
}

async function writeProject(options: {
  id: string;
  audioSeconds: number;
  analysedSeconds: number;
  tracks: number;
  tracksWithChords: number;
  edited?: { notes: number; clips: number };
  fades?: number;
}): Promise<void> {
  // The app's own modules, from the dev server. Hidden from the test runner,
  // which would try to resolve them itself.
  const load = new Function('path', 'return import(path)') as (
    path: string,
  ) => Promise<Record<string, (...args: never[]) => unknown>>;
  const storage = (await load(
    '/src/features/storage/ProjectStorageService.ts',
  )) as unknown as typeof import('../../src/features/storage/ProjectStorageService');
  const effects = (await load(
    '/src/features/tracks/EffectsChain.ts',
  )) as unknown as typeof import('../../src/features/tracks/EffectsChain');
  const { perceptsOf } = (await load(
    '/e2e/helpers/percepts.ts',
  )) as unknown as typeof import('./percepts');

  const { id, audioSeconds, analysedSeconds, edited } = options;
  const dry = effects.hashEffectAmounts(effects.DEFAULT_EFFECT_AMOUNTS);
  const audio = quietWav(audioSeconds);
  const tracks = Array.from({ length: options.tracks }, (_, index) => ({
    trackId: `${id}-${index}`,
    color: { r: 30 * index, g: 200 - 20 * index, b: 120 },
    fileName: `part ${index}.wav`,
    index,
    startTime: 0,
    // Only what is played of a recording is drawn.
    duration: analysedSeconds,
    // One of INSTRUMENT_LABELS, or every track would be classified again.
    instrument: 'guitar' as const,
    ...(edited && { clips: clipsOf(edited.clips) }),
    ...(options.fades && { curves: { volume: fadesOf(options.fades) } }),
  }));

  for (const { trackId, index } of tracks) {
    const root = 40 + 4 * index;
    await storage.saveAudioData(trackId, audio.slice(0));
    await storage.saveRhythmData(
      edited
        ? { trackId, bpm: 120, confidence: 4, ...beatsOf(edited.notes) }
        : { trackId, bpm: 120, confidence: 0, ticks: [], onsets: [] },
    );
    await storage.saveMelodyData({
      trackId,
      timeResolution: 0.01,
      notes: edited
        ? melody(root, edited.notes)
        : index < options.tracksWithChords
          ? chords(root, analysedSeconds)
          : [],
    });
    await storage.savePerceptsData({
      trackId,
      effectsParamsHash: dry,
      // Two notes a second, with some vibrato and a rest in every bar.
      features: perceptsOf(analysedSeconds, (time) =>
        time % 4 > 3.5
          ? null
          : {
              midi:
                root +
                (Math.floor(time * 2) % 7) +
                0.3 * Math.sin(time * 2 * Math.PI * 5),
              loudness: 1 - (time % 0.5),
              sharpness: index / 10,
            },
      ),
    });
  }
  await storage.saveProject({
    id,
    title: 'Budget',
    tracks,
    ...(options.fades && { mixCurves: { volume: fadesOf(options.fades) } }),
    nextColorId: options.tracks,
    nextIndex: options.tracks,
    createdAt: 0,
    updatedAt: 0,
  });

  function chords(root: number, seconds: number) {
    return Array.from({ length: Math.floor(seconds / 2) }, (_, bar) =>
      [0, 4, 7].map((interval) => ({
        startTime: bar * 2,
        endTime: bar * 2 + 1.5,
        midiNote: root + interval,
        confidence: 1,
      })),
    ).flat();
  }

  /** One after the other, without a rest. */
  function melody(root: number, count: number) {
    const length = analysedSeconds / count;
    return Array.from({ length: count }, (_, i) => ({
      startTime: i * length,
      endTime: (i + 0.9) * length,
      midiNote: root + (i % 7),
      confidence: 1,
    }));
  }

  function beatsOf(notes: number) {
    const length = analysedSeconds / notes;
    return {
      ticks: Array.from({ length: analysedSeconds * 2 }, (_, i) => i / 2),
      onsets: Array.from({ length: notes }, (_, i) => i * length),
    };
  }

  /** Each has a volume of its own, or they would be joined. */
  function clipsOf(count: number) {
    const length = analysedSeconds / count;
    return Array.from({ length: count }, (_, i) => ({
      id: `${i}`,
      start: i * length,
      offset: i * length,
      length,
      gainDb: -1 - (i % 9),
    }));
  }

  /** In and out by turns, one after the other. */
  function fadesOf(count: number) {
    const length = analysedSeconds / count;
    return Array.from({ length: count }, (_, i) => ({
      id: `${i}`,
      start: i * length,
      end: (i + 1) * length,
      from: i % 2,
      to: 1 - (i % 2),
    }));
  }

  function quietWav(seconds: number): ArrayBuffer {
    const sampleRate = 8000;
    const samples = seconds * sampleRate;
    const header = 44;
    const buffer = new ArrayBuffer(header + samples * 2);
    const view = new DataView(buffer);
    const text = (at: number, value: string) =>
      [...value].forEach((char, i) =>
        view.setUint8(at + i, char.charCodeAt(0)),
      );
    text(0, 'RIFF');
    view.setUint32(4, buffer.byteLength - 8, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) {
      const wave = Math.sin((2 * Math.PI * 220 * i) / sampleRate);
      view.setInt16(header + i * 2, 3000 * wave, true);
    }
    return buffer;
  }
}
