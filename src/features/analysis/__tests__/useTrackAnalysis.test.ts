import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  DEFAULT_EFFECT_AMOUNTS,
  type EffectAmounts,
  hashEffectAmounts,
} from '../../tracks/EffectsChain';
import { type TrackSound } from '../../tracks/TrackPitch';
import TrackAnalysisCache from '../TrackAnalysisCache';
import {
  EFFECTS_REFRESH_DEBOUNCE_MS,
  useTrackAnalysis,
} from '../useTrackAnalysis';

const TRACK = 'track-1';
const WET: EffectAmounts = { ...DEFAULT_EFFECT_AMOUNTS, space: 40 };
const WETTER: EffectAmounts = { ...DEFAULT_EFFECT_AMOUNTS, space: 80 };
const DRY_HASH = hashEffectAmounts(DEFAULT_EFFECT_AMOUNTS);

const audioBuffer = { name: 'dry' } as unknown as AudioBuffer;
const ORIGINAL: TrackSound = { audioBuffer, semitones: 0, isVoice: false };
const SHIFTED: TrackSound = {
  audioBuffer: { name: 'shifted' } as unknown as AudioBuffer,
  semitones: 3,
  isVoice: false,
};
const melody = { notes: [] };
const rhythm = { bpm: 120 };
/** Percepts that tell which sound they were made from. */
const perceptsOf = (sound: unknown) => ({ count: 1, sound });

const storage = vi.hoisted(() => ({
  loadMelodyData: vi.fn(),
  loadPerceptsData: vi.fn(),
  loadRhythmData: vi.fn(),
  saveMelodyData: vi.fn(),
  savePerceptsData: vi.fn(),
  saveRhythmData: vi.fn(),
}));
vi.mock('../../storage/ProjectStorageService', () => storage);

const render = vi.hoisted(() => vi.fn());
vi.mock('../../tracks/renderTrackOffline', () => ({ default: render }));

const service = {
  trackAnalysis: new TrackAnalysisCache(),
  analysisWorker: {
    analysePercepts: vi.fn(),
    extractMelody: vi.fn(),
    extractRhythm: vi.fn(),
  },
};
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => service,
}));
const { analysisWorker } = service;

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  service.trackAnalysis = new TrackAnalysisCache();
  for (const mock of Object.values(storage)) mock.mockResolvedValue(undefined);
  render.mockImplementation(async (_, { space }) => `space ${space}`);
  analysisWorker.analysePercepts.mockImplementation(async (sound) =>
    perceptsOf(sound),
  );
  analysisWorker.extractMelody.mockResolvedValue(melody);
  analysisWorker.extractRhythm.mockResolvedValue(rhythm);
});
afterEach(() => vi.useRealTimers());

it('analyses a new track and stores everything', async () => {
  const { result } = await mount();
  const features = perceptsOf(audioBuffer);
  expect(result.current).toEqual({
    percepts: features,
    effectsParamsHash: DRY_HASH,
    pitchSemitones: 0,
    melody,
    rhythm,
  });
  expect(render).not.toHaveBeenCalled();
  expect(storage.savePerceptsData).toHaveBeenCalledExactlyOnceWith({
    trackId: TRACK,
    features,
    effectsParamsHash: DRY_HASH,
  });
  expect(storage.saveMelodyData).toHaveBeenCalledWith({
    trackId: TRACK,
    ...melody,
  });
  expect(storage.saveRhythmData).toHaveBeenCalledWith({
    trackId: TRACK,
    ...rhythm,
  });
});

it('restores a stored track without analysing or storing anything', async () => {
  store({ effects: DEFAULT_EFFECT_AMOUNTS });
  const { result } = await mount();
  expect(result.current).toMatchObject({
    percepts: perceptsOf('stored'),
    melody,
    rhythm,
  });
  expectNoWork();
  expect(storage.savePerceptsData).not.toHaveBeenCalled();
});

it('restores a track with effects as it is', async () => {
  store({ effects: WET });
  const { result } = await mount(WET);
  expect(result.current!.percepts).toEqual(perceptsOf('stored'));
  expectNoWork();
});

it('analyses again when the stored row had other effects', async () => {
  store({ effects: DEFAULT_EFFECT_AMOUNTS });
  const { result } = await mount(WET);
  expect(result.current!.percepts).toEqual(perceptsOf('space 40'));
  expect(result.current!.effectsParamsHash).toBe(hashEffectAmounts(WET));
  // They come from the dry audio, so they still hold.
  expect(analysisWorker.extractMelody).not.toHaveBeenCalled();
  expect(analysisWorker.extractRhythm).not.toHaveBeenCalled();
});

it.each(['Melody', 'Rhythm'] as const)(
  'makes up for a missing row: %s',
  async (missing) => {
    store({ effects: DEFAULT_EFFECT_AMOUNTS });
    storage[`load${missing}Data`].mockResolvedValue(undefined);
    const { result } = await mount();
    expect(result.current).toMatchObject({ melody, rhythm });
    expect(storage[`save${missing}Data`]).toHaveBeenCalledOnce();
    expect(analysisWorker.analysePercepts).not.toHaveBeenCalled();
  },
);

// Tracks from before String mode have no percepts.
it('keeps the stored melody and rhythm when percepts are missing', async () => {
  store({ effects: DEFAULT_EFFECT_AMOUNTS });
  storage.loadPerceptsData.mockResolvedValue(undefined);
  const { result } = await mount();
  expect(result.current).toMatchObject({
    percepts: perceptsOf(audioBuffer),
    melody,
    rhythm,
  });
  expect(analysisWorker.extractMelody).not.toHaveBeenCalled();
  expect(analysisWorker.extractRhythm).not.toHaveBeenCalled();
});

// `undefined` is what a deleted track leaves (mawimbi#540).
it('stores nothing for a track deleted during the extraction', async () => {
  const slow = deferred();
  analysisWorker.extractMelody.mockReturnValue(slow.promise);
  const { unmount } = await mount();
  service.trackAnalysis.invalidate(TRACK);
  unmount();
  slow.resolve(melody);
  await settle();
  expect(storage.saveMelodyData).not.toHaveBeenCalled();
});

it('shows the picture without a melody or rhythm', async () => {
  analysisWorker.extractMelody.mockRejectedValue(new Error('no model'));
  analysisWorker.extractRhythm.mockRejectedValue(new Error('no beat'));
  const { result } = await mount();
  expect(result.current!.percepts).toEqual(perceptsOf(audioBuffer));
  expect(result.current!.melody).toBeUndefined();
  expect(warn).toHaveBeenCalledWith('[melody] Extraction failed: no model');
  expect(warn).toHaveBeenCalledWith('[rhythm] Extraction failed: no beat');
});

it('goes on when a result cannot be stored', async () => {
  storage.savePerceptsData.mockRejectedValue(new Error('disk full'));
  const { result } = await mount();
  expect(result.current!.percepts).toEqual(perceptsOf(audioBuffer));
  expect(warn).toHaveBeenCalledWith(
    '[percepts] Could not be stored: disk full',
  );
});

it('analyses once for several quick commits', async () => {
  const { result, rerender } = await mount();
  analysisWorker.analysePercepts.mockClear();
  rerender({ effects: WET, sound: ORIGINAL });
  await settle(EFFECTS_REFRESH_DEBOUNCE_MS - 1);
  rerender({ effects: WETTER, sound: ORIGINAL });
  await settle(EFFECTS_REFRESH_DEBOUNCE_MS - 1);
  expect(render).not.toHaveBeenCalled();
  await settle();
  expect(analysisWorker.analysePercepts).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({
    percepts: perceptsOf('space 80'),
    melody,
    rhythm,
  });
  expect(analysisWorker.extractMelody).toHaveBeenCalledOnce();
});

it('never lets an older commit land on a newer one', async () => {
  const { result, rerender } = await mount();
  const slow = deferred();
  analysisWorker.analysePercepts.mockReturnValueOnce(slow.promise);
  rerender({ effects: WET, sound: ORIGINAL });
  await settle();
  rerender({ effects: WETTER, sound: ORIGINAL });
  await settle();
  slow.resolve(perceptsOf('space 40'));
  await settle();
  expect(result.current!.percepts).toEqual(perceptsOf('space 80'));
  expect(result.current!.effectsParamsHash).toBe(hashEffectAmounts(WETTER));
});

it('stops the work on a commit when the next one comes', async () => {
  const { rerender, unmount } = await mount();
  const getSignal = (mock: typeof render, index: number) =>
    mock.mock.lastCall![index] as AbortSignal;
  render.mockReturnValueOnce(deferred().promise);
  rerender({ effects: WET, sound: ORIGINAL });
  await settle();
  const rendering = getSignal(render, 3);
  expect(rendering.aborted).toBe(false);
  rerender({ effects: WETTER, sound: ORIGINAL });
  expect(rendering.aborted).toBe(true);

  await settle();
  const analysing = getSignal(analysisWorker.analysePercepts, 1);
  expect(analysing.aborted).toBe(false);
  unmount();
  expect(analysing.aborted).toBe(true);
  expect(warn).not.toHaveBeenCalled();
});

it('drops a commit that is taken back at once', async () => {
  const { result, rerender } = await mount();
  const slow = deferred();
  analysisWorker.analysePercepts.mockReturnValueOnce(slow.promise);
  rerender({ effects: WET, sound: ORIGINAL });
  await settle();
  rerender({ effects: DEFAULT_EFFECT_AMOUNTS, sound: ORIGINAL });
  slow.resolve(perceptsOf('space 40'));
  await settle();
  expect(result.current!.effectsParamsHash).toBe(DRY_HASH);
});

it('keeps the last picture when a commit cannot be rendered', async () => {
  const { result, rerender } = await mount();
  render.mockRejectedValue(new Error('no context'));
  rerender({ effects: WET, sound: ORIGINAL });
  await settle();
  expect(result.current!.percepts).toEqual(perceptsOf(audioBuffer));
  expect(warn).toHaveBeenCalledWith('[percepts] Analysis failed: no context');
});

// Undo after a delete mounts the track again.
it('restores a deleted track that comes back', async () => {
  const { unmount } = await mount();
  unmount();
  service.trackAnalysis.invalidate(TRACK);
  store({ effects: DEFAULT_EFFECT_AMOUNTS });
  const { result } = await mount();
  expect(result.current!.percepts).toEqual(perceptsOf('stored'));
});

it('hears a shifted track, but reads the notes from the original', async () => {
  const { result } = await mount(WET, SHIFTED);
  const hash = hashEffectAmounts(WET, null, 3);
  expect(render).toHaveBeenCalledWith(
    SHIFTED.audioBuffer,
    WET,
    null,
    expect.any(AbortSignal),
  );
  expect(result.current).toMatchObject({
    effectsParamsHash: hash,
    pitchSemitones: 3,
  });
  expect(storage.savePerceptsData).toHaveBeenCalledWith(
    expect.objectContaining({ effectsParamsHash: hash }),
  );
  expect(analysisWorker.extractMelody).toHaveBeenCalledWith(audioBuffer);
  expect(analysisWorker.extractRhythm).toHaveBeenCalledWith(audioBuffer);
});

it('analyses again when the shifted sound is there, notes and all else stay', async () => {
  const { result, rerender } = await mount();
  rerender({ effects: undefined, sound: SHIFTED });
  await settle();
  // No effects, so there is nothing to render.
  expect(render).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({
    percepts: perceptsOf(SHIFTED.audioBuffer),
    pitchSemitones: 3,
    melody,
    rhythm,
  });
  expect(analysisWorker.extractMelody).toHaveBeenCalledOnce();
});

it.each([
  ['the audio', undefined, ORIGINAL],
  ['the shifted sound', audioBuffer, null],
])('waits for %s', async (_name, original, sound) => {
  renderHook(() => useTrackAnalysis(TRACK, original, sound));
  await settle();
  expect(storage.loadPerceptsData).not.toHaveBeenCalled();
});

async function mount(effects?: EffectAmounts, sound: TrackSound = ORIGINAL) {
  const hook = renderHook(
    (props: { effects?: EffectAmounts; sound: TrackSound }) =>
      useTrackAnalysis(TRACK, audioBuffer, props.sound, props.effects),
    { initialProps: { effects, sound } },
  );
  await settle();
  return hook;
}

function settle(ms = EFFECTS_REFRESH_DEBOUNCE_MS) {
  return act(() => vi.advanceTimersByTimeAsync(ms));
}

function store({ effects }: { effects: EffectAmounts }) {
  storage.loadPerceptsData.mockResolvedValue({
    trackId: TRACK,
    features: perceptsOf('stored'),
    effectsParamsHash: hashEffectAmounts(effects),
  });
  storage.loadMelodyData.mockResolvedValue(melody);
  storage.loadRhythmData.mockResolvedValue(rhythm);
}

function expectNoWork() {
  expect(render).not.toHaveBeenCalled();
  for (const mock of Object.values(analysisWorker)) {
    expect(mock).not.toHaveBeenCalled();
  }
}

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
}
