import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { saveFile } from '../../../shared/saveFile';
import { writeProjectFile, type WrittenProjectFile } from '../projectFile';
import { createInitialState } from '../projectPageReducer';
import {
  loadAudioData,
  loadFindings,
} from '../../storage/ProjectStorageService';
import { useSaveProjectFile } from '../useSaveProjectFile';

const message = vi.fn();
const dismiss = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/message', () => ({
  default: () => message,
  dismissMessage: dismiss,
}));
vi.mock('../projectFile', async (original) => ({
  ...(await original<typeof import('../projectFile')>()),
  writeProjectFile: vi.fn(),
}));
vi.mock('../../storage/ProjectStorageService', () => ({
  loadAudioData: vi.fn(),
  loadFindings: vi.fn(),
}));
vi.mock('../../../shared/saveFile', async (original) => ({
  ...(await original<typeof import('../../../shared/saveFile')>()),
  saveFile: vi.fn(),
}));

const trackService = { retrieveAudioBuffer: vi.fn() };
const recordingService = { isTransportLocked: vi.fn() };
const trackAnalysis = { get: vi.fn() };
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => ({
    trackService,
    recordingService,
    trackAnalysis,
  }),
}));

const state = {
  ...createInitialState('project'),
  title: 'Song',
  tracks: [mockTrack()],
};
const file = new Blob();
const mount = () => renderHook(() => useSaveProjectFile(() => state));

/** What the file would hold for the track. */
async function getWrittenAudio() {
  const { result } = mount();
  await act(() => result.current.saveProjectFile());
  return vi.mocked(writeProjectFile).mock.calls[0][1]('track-0');
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(writeProjectFile).mockResolvedValue({ file, missing: [] });
  vi.mocked(loadAudioData).mockResolvedValue(null);
  trackService.retrieveAudioBuffer.mockReturnValue(undefined);
  recordingService.isTransportLocked.mockReturnValue(false);
});

it('saves the project under its title', async () => {
  const { result } = mount();
  await act(() => result.current.saveProjectFile());
  expect(writeProjectFile).toHaveBeenCalledWith(
    state,
    expect.any(Function),
    expect.any(Function),
  );
  expect(saveFile).toHaveBeenCalledExactlyOnceWith(file, 'Song.mawimbi');
  expect(message).toHaveBeenLastCalledWith(
    'Saved Song.mawimbi',
    expect.objectContaining({ type: 'success' }),
  );
});

it('takes the uploaded file where there is one', async () => {
  const stored = new ArrayBuffer(8);
  vi.mocked(loadAudioData).mockResolvedValue(stored);
  expect(await getWrittenAudio()).toBe(stored);
});

it.each(['is not stored', 'cannot be read'])(
  'takes the sound from memory when it %s',
  async (reason) => {
    if (reason === 'cannot be read') {
      vi.mocked(loadAudioData).mockRejectedValue(new Error('broken'));
    }
    trackService.retrieveAudioBuffer.mockReturnValue({
      numberOfChannels: 2,
      sampleRate: 48000,
      getChannelData: (channel: number) => new Float32Array([channel, 0]),
    });
    const wav = new DataView((await getWrittenAudio())!);
    expect(wav.getUint32(24, true)).toBe(48000);
    const [left, right] = [44, 46].map((at) => wav.getInt16(at, true));
    expect([left, right]).toEqual([0, 32767]);
  },
);

it('takes what is known now, and from storage what is not in memory', async () => {
  const stored = {
    melodies: { notes: [], timeResolution: 1 },
    rhythms: { bpm: 1, confidence: 1, ticks: [], onsets: [] },
    transcriptions: { language: 'no', segments: [] },
  };
  vi.mocked(loadFindings).mockResolvedValue(stored);
  const rhythm = { ...stored.rhythms, bpm: 2 };
  const percepts = { count: 0 };
  trackAnalysis.get.mockReturnValue({
    percepts,
    effectsParamsHash: 'new',
    rhythm,
  });
  const { result } = mount();
  await act(() => result.current.saveProjectFile());
  const collect = vi.mocked(writeProjectFile).mock.calls[0][2];
  expect(await collect('track-0')).toEqual({
    ...stored,
    percepts: { features: percepts, effectsParamsHash: 'new' },
    rhythms: rhythm,
  });

  vi.mocked(loadFindings).mockRejectedValue(new Error('broken'));
  expect(await collect('track-0')).toMatchObject({ rhythms: rhythm });
});

it('has nothing for a track that is neither stored nor in memory', async () => {
  expect(await getWrittenAudio()).toBeNull();
});

it('says what had to be left out, for as long as it takes to read it', async () => {
  vi.mocked(writeProjectFile).mockResolvedValue({ file, missing: ['a.wav'] });
  const { result } = mount();
  await act(() => result.current.saveProjectFile());
  expect(saveFile).toHaveBeenCalledOnce();
  expect(message).toHaveBeenLastCalledWith(
    expect.stringContaining('without a.wav'),
    expect.objectContaining({ type: 'warning', isLasting: true }),
  );
});

it('does not start twice, or during a recording', async () => {
  const { result } = mount();
  await act(async () => {
    await Promise.all([
      result.current.saveProjectFile(),
      result.current.saveProjectFile(),
    ]);
  });
  expect(saveFile).toHaveBeenCalledOnce();
  recordingService.isTransportLocked.mockReturnValue(true);
  await act(() => result.current.saveProjectFile());
  expect(saveFile).toHaveBeenCalledOnce();
});

it('reports a failure, and can be used again', async () => {
  vi.mocked(writeProjectFile).mockRejectedValueOnce(new Error('no memory'));
  const { result } = mount();
  await act(() => result.current.saveProjectFile());
  expect(saveFile).not.toHaveBeenCalled();
  expect(message).toHaveBeenLastCalledWith(
    'Could not save the project file',
    expect.objectContaining({ type: 'error' }),
  );
  await act(() => result.current.saveProjectFile());
  expect(saveFile).toHaveBeenCalledOnce();
});

it('saves nothing after the project was left', async () => {
  let finish: (written: WrittenProjectFile) => void;
  vi.mocked(writeProjectFile).mockReturnValue(
    new Promise((resolve) => (finish = resolve)),
  );
  const { result, unmount } = mount();
  let saving: Promise<void>;
  act(() => {
    saving = result.current.saveProjectFile();
  });
  unmount();
  finish!({ file, missing: [] });
  await saving!;
  expect(saveFile).not.toHaveBeenCalled();
  expect(dismiss).toHaveBeenCalled();
});
