import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { createInitialState } from '../../project/projectPageReducer';
import { DEFAULT_EFFECT_AMOUNTS } from '../../tracks/EffectsChain';
import { STEREO_GAIN_DB } from '../../tracks/channelVolume';
import { type Track } from '../../tracks/types';
import renderMix, { type Mix } from '../renderMix';
import { saveFile } from '../../../shared/saveFile';
import { useExportMix } from '../useExportMix';

const message = vi.fn();
const dismiss = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/message', () => ({
  default: () => message,
  dismissMessage: dismiss,
}));
vi.mock('../renderMix', () => ({ default: vi.fn() }));
vi.mock('../../../shared/saveFile', async (original) => ({
  ...(await original<typeof import('../../../shared/saveFile')>()),
  saveFile: vi.fn(),
}));

const trackService = {
  whenSoundReady: vi.fn(),
  retrieveSound: vi.fn(),
  retrieveNormalizationGainDb: vi.fn(),
};
const recordingService = { isTransportLocked: vi.fn() };
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => ({ trackService, recordingService }),
}));

const sound = {} as AudioBuffer;
const clip = { id: 'a', start: 1, offset: 2, length: 3 };
const mix: Mix = {
  channels: [new Float32Array(1), new Float32Array(1)],
  sampleRate: 44100,
  reductionDb: 0,
};

let state = createInitialState('project');
const setTracks = (...tracks: Partial<Track>[]) => {
  state = {
    ...state,
    title: 'Song',
    tracks: tracks.map((track, i) => mockTrack({ trackId: `${i}`, ...track })),
  };
};
const mount = () => renderHook(() => useExportMix(() => state));

beforeEach(() => {
  state = createInitialState('project');
  setTracks({ volume: 100 });
  trackService.whenSoundReady.mockResolvedValue(undefined);
  trackService.retrieveSound.mockReturnValue(sound);
  trackService.retrieveNormalizationGainDb.mockReturnValue(3);
  recordingService.isTransportLocked.mockReturnValue(false);
  vi.mocked(renderMix).mockResolvedValue(mix);
});

it('renders the audible tracks as they are set, and saves the file', async () => {
  setTracks({ volume: 100, startTime: 2 }, { mute: true });
  const { result } = mount();
  await act(() => result.current.exportMix());

  expect(renderMix).toHaveBeenCalledExactlyOnceWith(
    [
      expect.objectContaining({
        sound,
        clips: [expect.objectContaining({ start: 2, offset: 0 })],
        volumeDb: 3 + STEREO_GAIN_DB,
        echoSync: null,
      }),
    ],
    DEFAULT_EFFECT_AMOUNTS,
    [],
    44100,
  );
  expect(saveFile).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: 'audio/wav' }),
    'Song.wav',
  );
  expect(message.mock.calls.map(([, { type }]) => type)).toEqual([
    'loading',
    'success',
  ]);
  expect(message).toHaveBeenLastCalledWith(
    'Exported Song.wav',
    expect.anything(),
  );
});

it('says by how much a mix was turned down', async () => {
  vi.mocked(renderMix).mockResolvedValue({ ...mix, reductionDb: 3.24 });
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(message).toHaveBeenLastCalledWith(
    expect.stringContaining('turned down by 3.2 dB'),
    expect.objectContaining({ type: 'success' }),
  );
});

it('does not start twice, and can be used again afterwards', async () => {
  const { result } = mount();
  await act(async () => {
    await Promise.all([result.current.exportMix(), result.current.exportMix()]);
  });
  expect(saveFile).toHaveBeenCalledOnce();
  expect(result.current.isExporting).toBe(false);
  await act(() => result.current.exportMix());
  expect(saveFile).toHaveBeenCalledTimes(2);
});

it('does not start during a recording', async () => {
  recordingService.isTransportLocked.mockReturnValue(true);
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(message).not.toHaveBeenCalled();
  expect(renderMix).not.toHaveBeenCalled();
});

it('takes along what is edited while it waits for a pitch', async () => {
  trackService.whenSoundReady.mockImplementationOnce(async () => {
    setTracks({ startTime: 5 });
  });
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(trackService.whenSoundReady).toHaveBeenCalledTimes(2);
  expect(vi.mocked(renderMix).mock.calls[0][0][0].clips[0].start).toBe(5);
});

it('takes the clips of a track, and leaves out one that has none left', async () => {
  setTracks({ clips: [clip] }, { clips: [] });
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(renderMix).toHaveBeenCalledExactlyOnceWith(
    [expect.objectContaining({ clips: [clip] })],
    DEFAULT_EFFECT_AMOUNTS,
    [],
    44100,
  );
});

it('takes the effects of the whole mix', async () => {
  const mixEffects = { crush: 0, tone: 20, echo: 0, space: 40 };
  state = { ...state, mixEffects };
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(renderMix).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    mixEffects,
    [],
    44100,
  );
});

it('says so when no sound could be loaded', async () => {
  trackService.retrieveSound.mockReturnValue(undefined);
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(renderMix).not.toHaveBeenCalled();
  expect(message).toHaveBeenLastCalledWith(
    'There is nothing to export',
    expect.anything(),
  );
});

it('reports a failure, and can be used again', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(renderMix).mockRejectedValueOnce(new Error('out of memory'));
  const { result } = mount();
  await act(() => result.current.exportMix());
  expect(saveFile).not.toHaveBeenCalled();
  expect(message).toHaveBeenLastCalledWith(
    'Could not export the mix',
    expect.objectContaining({ type: 'error' }),
  );
  await act(() => result.current.exportMix());
  expect(saveFile).toHaveBeenCalledOnce();
});

it('saves nothing after the project was left', async () => {
  let finish: (mix: Mix) => void;
  vi.mocked(renderMix).mockReturnValue(
    new Promise((resolve) => (finish = resolve)),
  );
  const { result, unmount } = mount();
  const exporting = result.current.exportMix();
  await vi.waitFor(() => expect(renderMix).toHaveBeenCalled());
  unmount();
  expect(dismiss).toHaveBeenCalledOnce();
  finish!(mix);
  await exporting;
  expect(saveFile).not.toHaveBeenCalled();
  expect(message).toHaveBeenCalledOnce();
});
