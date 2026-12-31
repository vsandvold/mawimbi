import { fireEvent } from '@testing-library/react';
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import * as Tone from 'tone';
import AudioService from '../../audio/AudioService';
import { mockTrack } from '../../../testUtils';
import {
  useAutomaticLyrics,
  useClassificationSync,
  useSpacebarPlaybackToggle,
  useMicrophone,
  useTempoSync,
  useTotalTime,
} from '../workstationEffects';
import {
  askToKeepStorage,
  saveAudioData,
} from '../../storage/ProjectStorageService';
import { type RhythmData } from '../../rhythm/RhythmAnalyser';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';

const audioService = AudioService.getInstance();
const playbackService = audioService.playbackService;
const recordingService = audioService.recordingService;
const trackService = audioService.trackService;
const classificationService = audioService.classificationService;

const mockProjectDispatch = vi.fn();
vi.mock('../../project/useProjectDispatch', () => ({
  default: () => mockProjectDispatch,
}));

vi.mock('../../storage/ProjectStorageService', () => ({
  saveAudioData: vi.fn(),
  askToKeepStorage: vi.fn(),
}));

const { mockMessage } = vi.hoisted(() => ({
  mockMessage: vi.fn(),
}));

vi.mock('../../../shared/message', () => ({
  default: () => mockMessage,
}));

afterEach(() => {
  vi.restoreAllMocks();
  playbackService.reset();
  recordingService.reset();
  classificationService.reset();
  Tone.getTransport().seconds = 0;
  vi.clearAllMocks();
});

describe('useSpacebarPlaybackToggle', () => {
  it('toggles playback with spacebar', () => {
    renderHook(() => useSpacebarPlaybackToggle());

    expect(playbackService.isPlaying).toBe(false);

    fireEvent.keyUp(window, { key: ' ', code: 'Space' });

    expect(playbackService.isPlaying).toBe(true);
  });

  it('does not toggle playback with spacebar while recording', () => {
    recordingService.arm();
    recordingService.startRecording();

    renderHook(() => useSpacebarPlaybackToggle());

    fireEvent.keyUp(window, { key: ' ', code: 'Space' });

    expect(playbackService.isPlaying).toBe(false);
  });
});

describe('useTotalTime', () => {
  const LONG = [mockTrack({ trackId: 'long' })];
  const SHORT = [mockTrack({ trackId: 'short' })];

  const shortenAt = (time: number) => {
    vi.spyOn(trackService, 'getTotalTime').mockImplementation((tracks) =>
      tracks === LONG ? 10 : 4,
    );
    const { rerender } = renderHook(({ tracks }) => useTotalTime(tracks), {
      initialProps: { tracks: LONG },
    });
    playbackService.seekTo(time);
    rerender({ tracks: SHORT });
  };

  it('takes a playhead beyond the new end back to it', () => {
    shortenAt(7);
    expect(playbackService.totalTime).toBe(4);
    expect(playbackService.getEngineTime()).toBe(4);
    expect(playbackService.transportTime).toBe(4);
  });

  it('leaves the playhead where it is inside of the song', () => {
    shortenAt(3);
    expect(playbackService.getEngineTime()).toBe(3);
  });

  it('leaves the playhead of a take alone', () => {
    recordingService.arm();
    recordingService.startRecording();
    shortenAt(7);
    expect(playbackService.getEngineTime()).toBe(7);
  });
});

describe('useMicrophone', () => {
  beforeEach(() => {
    // Spy on recording service async methods
    vi.spyOn(recordingService, 'startOverdubRecording').mockResolvedValue(
      undefined,
    );
    vi.spyOn(recordingService, 'stopOverdubRecording').mockResolvedValue({
      audioBuffer: {} as AudioBuffer,
      arrayBuffer: new ArrayBuffer(16),
      startTime: 0,
    });
    vi.spyOn(recordingService, 'isOverdubRecording').mockReturnValue(true);

    vi.spyOn(trackService, 'createRecordedTrack').mockReturnValue({
      trackId: 'recorded-track-1',
      initialVolume: 80,
      duration: 5,
    });
  });

  it('starts overdub recording on the audio engine', async () => {
    renderHook(({ isRec }: { isRec: boolean }) => useMicrophone(isRec), {
      initialProps: { isRec: true },
    });

    await act(async () => {});

    expect(recordingService.startOverdubRecording).toHaveBeenCalledOnce();
  });

  it('stops overdub recording and creates a track', async () => {
    const { rerender } = renderHook(
      ({ isRec }: { isRec: boolean }) => useMicrophone(isRec),
      { initialProps: { isRec: true } },
    );
    await act(async () => {});

    rerender({ isRec: false });
    await act(async () => {});

    expect(recordingService.stopOverdubRecording).toHaveBeenCalledOnce();
    expect(trackService.createRecordedTrack).toHaveBeenCalledWith(
      expect.anything(),
      0,
    );
    expect(mockProjectDispatch).toHaveBeenCalledWith([
      'ADD_TRACK',
      {
        trackId: 'recorded-track-1',
        fileName: 'Recording',
        startTime: 0,
        duration: 5,
        volume: 80,
      },
    ]);
  });

  it('reports the recording as done once it is stored', async () => {
    const { rerender } = renderHook(
      ({ isRec }: { isRec: boolean }) => useMicrophone(isRec),
      { initialProps: { isRec: true } },
    );
    await act(async () => {});
    let finishStoring = () => {};
    vi.mocked(saveAudioData).mockReturnValueOnce(
      new Promise((resolve) => (finishStoring = resolve)),
    );
    const done = ['Recording stopped', expect.anything()] as const;

    rerender({ isRec: false });
    await act(async () => {});
    expect(saveAudioData).toHaveBeenCalledOnce();
    // The user can go on in the meantime.
    expect(recordingService.recordingState).toBe('idle');
    expect(mockMessage).not.toHaveBeenCalledWith(...done);

    await act(async () => finishStoring());
    expect(mockMessage).toHaveBeenCalledWith(...done);
    expect(askToKeepStorage).toHaveBeenCalledOnce();
  });

  it('keeps a recording that cannot be stored, and warns', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rerender } = renderHook(
      ({ isRec }: { isRec: boolean }) => useMicrophone(isRec),
      { initialProps: { isRec: true } },
    );
    await act(async () => {});
    vi.mocked(saveAudioData).mockRejectedValueOnce(
      new DOMException('', 'QuotaExceededError'),
    );

    rerender({ isRec: false });
    await act(async () => {});

    expect(mockProjectDispatch).toHaveBeenCalledOnce();
    expect(mockMessage).toHaveBeenLastCalledWith(
      'Recording is not saved. Storage is full. Delete another project, or save a project file from the "More" menu.',
      {
        type: 'warning',
        key: 'recording-recorded-track-1',
        isLasting: true,
      },
    );
    expect(mockMessage).not.toHaveBeenCalledWith(
      'Recording stopped',
      expect.anything(),
    );
  });

  it('transitions recording state to idle when recording stops', async () => {
    recordingService.arm();
    recordingService.startRecording();

    const { rerender } = renderHook(
      ({ isRec }: { isRec: boolean }) => useMicrophone(isRec),
      { initialProps: { isRec: true } },
    );
    await act(async () => {});

    rerender({ isRec: false });
    await act(async () => {});

    expect(recordingService.recordingState).toBe('idle');
  });

  it('starts playback after overdub recording begins', async () => {
    renderHook(({ isRec }: { isRec: boolean }) => useMicrophone(isRec), {
      initialProps: { isRec: true },
    });

    await act(async () => {});

    // useMicrophone calls play() after startOverdubRecording() so the
    // scrubber animation loop activates.  When recording from position 0,
    // useCountIn does not call play() (no lead-in), so this is the first
    // play() call.  When lead-in was available, play() was already called
    // by useCountIn and this is a no-op.
    expect(playbackService.isPlaying).toBe(true);
  });

  it('pauses at current position when recording stops', async () => {
    vi.spyOn(playbackService, 'getEngineTime').mockReturnValue(5.0);

    const { rerender } = renderHook(
      ({ isRec }: { isRec: boolean }) => useMicrophone(isRec),
      { initialProps: { isRec: true } },
    );
    await act(async () => {});

    rerender({ isRec: false });
    await act(async () => {});

    expect(playbackService.isPlaying).toBe(false);
    expect(playbackService.transportTime).toBe(5.0);
  });
});

describe('useClassificationSync', () => {
  const track1 = mockTrack({ trackId: 'track-1' });

  const mockAudioBuffer = {
    numberOfChannels: 1,
    length: 132300,
    sampleRate: 44100,
    duration: 3,
    getChannelData: () => new Float32Array(132300).fill(0.5),
  } as unknown as AudioBuffer;

  it('dispatches SET_INSTRUMENT when classification completes', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const service = classificationService as any;
    vi.spyOn(service, 'classifyInWorker').mockResolvedValue({
      label: 'voice',
      score: 0.93,
    });

    const { rerender } = renderHook(
      ({ tracks }) => useClassificationSync(tracks),
      { initialProps: { tracks: [track1] } },
    );

    await act(async () => {
      await classificationService.classify('track-1', mockAudioBuffer);
    });

    rerender({ tracks: [track1] });

    expect(mockProjectDispatch).toHaveBeenCalledWith([
      'SET_INSTRUMENT',
      { trackId: 'track-1', instrument: 'vocals' },
    ]);
  });

  it('does not dispatch when classification is not done', () => {
    renderHook(({ tracks }) => useClassificationSync(tracks), {
      initialProps: { tracks: [track1] },
    });

    expect(mockProjectDispatch).not.toHaveBeenCalledWith(
      expect.arrayContaining(['SET_INSTRUMENT']),
    );
  });

  it('does not dispatch duplicate SET_INSTRUMENT for the same track', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const service = classificationService as any;
    vi.spyOn(service, 'classifyInWorker').mockResolvedValue({
      label: 'voice',
      score: 0.93,
    });

    const { rerender } = renderHook(
      ({ tracks }) => useClassificationSync(tracks),
      { initialProps: { tracks: [track1] } },
    );

    await act(async () => {
      await classificationService.classify('track-1', mockAudioBuffer);
    });

    rerender({ tracks: [track1] });
    rerender({ tracks: [track1] });

    const instrumentCalls = mockProjectDispatch.mock.calls.filter(
      (call) => call[0]?.[0] === 'SET_INSTRUMENT',
    );
    expect(instrumentCalls).toHaveLength(1);
  });

  // A track that already carries a label got it from the user's dropdown or
  // from a previous session's persisted state. Classification fills an empty
  // field; it never overrules one that is already set.
  it('does not overwrite an instrument the track already has', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const service = classificationService as any;
    vi.spyOn(service, 'classifyInWorker').mockResolvedValue({
      label: 'guitar',
      score: 0.7,
    });

    const track = mockTrack({ trackId: 'track-1', instrument: 'drums' });

    const { rerender } = renderHook(
      ({ tracks }) => useClassificationSync(tracks),
      { initialProps: { tracks: [track] } },
    );

    await act(async () => {
      await classificationService.classify('track-1', mockAudioBuffer);
    });

    rerender({ tracks: [track] });

    const instrumentCalls = mockProjectDispatch.mock.calls.filter(
      (call) => call[0]?.[0] === 'SET_INSTRUMENT',
    );
    expect(instrumentCalls).toEqual([]);
  });
});

describe('useTempoSync', () => {
  const { trackAnalysis } = audioService;
  const rhythm: RhythmData = {
    bpm: 119.84,
    confidence: 3.77,
    ticks: [0.5, 1.0],
    onsets: [0.02, 0.51],
  };

  // The cache is a singleton on the AudioService — a track left behind by
  // one test would make the next one's initial sync fire for the wrong data.
  afterEach(() => trackAnalysis.invalidateAll());

  const cacheTrack = (trackId: string) =>
    trackAnalysis.setPercepts(trackId, {} as PerceptualFeatures, 'dry');

  const tempoCalls = () =>
    mockProjectDispatch.mock.calls.filter(
      (call) => call[0]?.[0] === 'SET_TRACK_TEMPO',
    );

  it('dispatches SET_TRACK_TEMPO for rhythm already cached at mount', () => {
    cacheTrack('track-1');
    trackAnalysis.setRhythm('track-1', rhythm);

    renderHook(({ tracks }) => useTempoSync(tracks), {
      initialProps: { tracks: [mockTrack({ trackId: 'track-1' })] },
    });

    expect(mockProjectDispatch).toHaveBeenCalledWith([
      'SET_TRACK_TEMPO',
      { trackId: 'track-1', tempo: { bpm: 119.84, confidence: 3.77 } },
    ]);
  });

  it('dispatches when rhythm analysis lands after mount', () => {
    cacheTrack('track-1');

    renderHook(({ tracks }) => useTempoSync(tracks), {
      initialProps: { tracks: [mockTrack({ trackId: 'track-1' })] },
    });
    expect(tempoCalls()).toHaveLength(0);

    // Nothing re-renders the workstation when a worker round-trip resolves,
    // so this only works through the cache's own subscription.
    act(() => trackAnalysis.setRhythm('track-1', rhythm));

    expect(tempoCalls()).toHaveLength(1);
  });

  it('does not re-dispatch a tempo the track already carries', () => {
    cacheTrack('track-1');
    trackAnalysis.setRhythm('track-1', rhythm);
    const track = mockTrack({
      trackId: 'track-1',
      tempo: { bpm: rhythm.bpm, confidence: rhythm.confidence },
    });

    const { rerender } = renderHook(({ tracks }) => useTempoSync(tracks), {
      initialProps: { tracks: [track] },
    });
    rerender({ tracks: [track] });

    expect(tempoCalls()).toHaveLength(0);
  });

  it('never dispatches a non-finite estimate', () => {
    // The already-synced guard compares with `===`, which is always false
    // for NaN — dispatching one would re-enter the effect through the new
    // `tracks` array and dispatch again without end, freezing the tab
    // rather than showing a wrong number (`/code-review` on #559).
    cacheTrack('track-1');
    const track = mockTrack({ trackId: 'track-1' });

    const { rerender } = renderHook(({ tracks }) => useTempoSync(tracks), {
      initialProps: { tracks: [track] },
    });
    act(() =>
      trackAnalysis.setRhythm('track-1', { ...rhythm, bpm: Number.NaN }),
    );
    // Stands in for the re-render a dispatch would have caused: if one had
    // slipped through, this is the iteration that would dispatch again.
    rerender({ tracks: [track] });

    expect(tempoCalls()).toHaveLength(0);
  });

  it('does not write back a tempo for a track deleted mid-analysis', () => {
    cacheTrack('track-1');
    cacheTrack('track-2');
    const surviving = mockTrack({ trackId: 'track-2' });

    const { rerender } = renderHook(({ tracks }) => useTempoSync(tracks), {
      initialProps: { tracks: [mockTrack({ trackId: 'track-1' }), surviving] },
    });

    // The user deletes track-1 while the worker is still running; both
    // analyses then resolve, one against a track the project no longer has.
    rerender({ tracks: [surviving] });
    act(() => {
      trackAnalysis.setRhythm('track-1', rhythm);
      trackAnalysis.setRhythm('track-2', rhythm);
    });

    // track-2's dispatch is the positive control: without it, "no dispatch
    // for track-1" would also pass if nothing were listening at all.
    expect(tempoCalls().map((call) => call[0][1].trackId)).toEqual(['track-2']);
  });
});

describe('useAutomaticLyrics', () => {
  const audioBuffer = {} as AudioBuffer;
  const vocals = mockTrack({ trackId: 'vocals', instrument: 'vocals' });
  const guitar = mockTrack({ trackId: 'guitar', instrument: 'guitar' });
  const { transcriptionService } = audioService;

  it('transcribes a track as soon as it is vocal', () => {
    vi.spyOn(trackService, 'retrieveAudioBuffer').mockReturnValue(audioBuffer);
    const transcribe = vi
      .spyOn(transcriptionService, 'transcribe')
      .mockResolvedValue();
    const { rerender } = renderHook((tracks) => useAutomaticLyrics(tracks), {
      initialProps: [guitar],
    });
    expect(transcribe).not.toHaveBeenCalled();
    rerender([guitar, vocals]);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(transcribe).toHaveBeenCalledWith('vocals', audioBuffer);
  });

  it('leaves a failed track to the user', () => {
    vi.spyOn(trackService, 'retrieveAudioBuffer').mockReturnValue(audioBuffer);
    vi.spyOn(transcriptionService, 'getTranscriptionState').mockReturnValue(
      'error',
    );
    const transcribe = vi.spyOn(transcriptionService, 'transcribe');
    renderHook(() => useAutomaticLyrics([vocals]));
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('waits for a track without sound', () => {
    vi.spyOn(trackService, 'retrieveAudioBuffer').mockReturnValue(undefined);
    const transcribe = vi.spyOn(transcriptionService, 'transcribe');
    renderHook(() => useAutomaticLyrics([vocals]));
    expect(transcribe).not.toHaveBeenCalled();
  });
});
