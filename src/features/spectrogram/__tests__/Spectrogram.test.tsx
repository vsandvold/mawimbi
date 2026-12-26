import { render, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import AudioService from '../../audio/AudioService';
import { resetAllSignals } from '../../tracks/__tests__/testUtils';
import { mockTrack } from '../../../testUtils';
import Spectrogram from '../Spectrogram';
import { type TimelineRenderCallback } from '../TimelineRenderLoop';
import {
  ONSET_TICK_LENGTH_PX,
  ONSET_TICK_THICKNESS_PX,
} from '../../rhythm/rhythmOverlayRenderer';

const audioService = AudioService.getInstance();
const playbackService = audioService.playbackService;
const recordingService = audioService.recordingService;
const trackService = audioService.trackService;

const { mockRegister } = vi.hoisted(() => ({
  mockRegister: vi.fn().mockReturnValue(() => {}),
}));

// Only the loop singleton is replaced — `getContentOffsetTop` is a real
// DOM walk `Spectrogram`'s measure phase calls directly (it moved into this
// module in spec 008 M3 so the rhythm overlay shares one implementation),
// and stubbing it would quietly zero out every container offset these
// tests' draw assertions depend on.
vi.mock('../TimelineRenderLoop', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../TimelineRenderLoop')>()),
  timelineRenderLoop: { register: mockRegister },
}));

/**
 * A generously large shared window (mawimbi#541) so a recording test's
 * `contentHeight` (elapsed seconds × pixelsPerSecond, well under 1000px in
 * these tests) always fits inside it — the recording draw path only
 * produces visible output when `contentHeight <= win.height`.
 */
const TEST_SHARED_WINDOW = { width: 800, height: 1000, contentTop: 0 };

/** Drives a `Spectrogram`'s most recently registered render-loop callback
 * through one measure+write frame, mirroring what `TimelineRenderLoop`
 * would do on an active frame. */
function runRegisteredFrame(): void {
  const calls = mockRegister.mock.calls;
  const registration = calls[calls.length - 1]?.[0] as
    TimelineRenderCallback | undefined;
  registration?.measure(TEST_SHARED_WINDOW);
  registration?.write(TEST_SHARED_WINDOW);
}

// OffscreenCanvas mock for RecordingBuffer
vi.stubGlobal(
  'OffscreenCanvas',
  class {
    width: number;
    height: number;
    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
    getContext() {
      return {
        putImageData: vi.fn(),
        drawImage: vi.fn(),
        clearRect: vi.fn(),
        createImageData: (w: number, h: number) => ({
          width: w,
          height: h,
          data: new Uint8ClampedArray(w * h * 4),
        }),
      };
    }
  },
);

const mockAnalyse = vi.fn().mockResolvedValue(undefined);
const mockGetEntry = vi.fn().mockReturnValue(undefined);
const mockGetVisualizationData = vi.fn().mockReturnValue(new Uint8Array(774));

vi.mock('../FrequencyVisualizer', () => ({
  default: vi.fn().mockImplementation(function () {
    return {
      frequencyBinCount: 774,
      getVisualizationData: mockGetVisualizationData,
      dispose: vi.fn(),
    };
  }),
}));

const { mockRetrieveAudioBuffer, mockRetrieveStartTime } = vi.hoisted(() => ({
  mockRetrieveAudioBuffer: vi.fn(),
  mockRetrieveStartTime: vi.fn().mockReturnValue(0),
}));

vi.mock('../../project/ProjectStorageService', () => ({
  loadSpectrogramData: vi.fn().mockResolvedValue(null),
  saveSpectrogramData: vi.fn().mockResolvedValue(undefined),
  loadMelodyData: vi.fn().mockResolvedValue(null),
  saveMelodyData: vi.fn().mockResolvedValue(undefined),
  loadRhythmData: vi.fn().mockResolvedValue(null),
  loadPerceptsData: vi.fn().mockResolvedValue(null),
  savePerceptsData: vi.fn().mockResolvedValue(undefined),
  saveRhythmData: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => ({
    spectrogramCache: {
      analyse: mockAnalyse,
      getEntry: mockGetEntry,
      restore: vi.fn(),
      getMelody: vi.fn(),
      setMelody: vi.fn(),
      setRhythm: vi.fn(),
      getPercepts: vi.fn(),
      setPercepts: vi.fn(),
      extractPerceptsInWorker: vi.fn().mockRejectedValue(new Error('unused')),
      subscribeToEntry: vi.fn().mockReturnValue(() => {}),
      extractMelodyInWorker: vi
        .fn()
        .mockResolvedValue({ notes: [], timeResolution: 0.0029 }),
      extractRhythmInWorker: vi
        .fn()
        .mockResolvedValue({ bpm: 120, confidence: 3, ticks: [], onsets: [] }),
    },
  }),
}));

vi.mock('../../playback/usePlaybackService', () => ({
  usePlaybackService: () => ({
    get isPlaying() {
      return playbackService.signals.isPlaying.value;
    },
    get transportTime() {
      return playbackService.signals.transportTime.value;
    },
    get playbackState() {
      return playbackService.signals.playbackState.value;
    },
    play: () => playbackService.play(),
    pause: () => playbackService.pause(),
    rewind: () => playbackService.rewind(),
    togglePlayback: () => playbackService.togglePlayback(),
    seekTo: (t: number) => playbackService.seekTo(t),
    getEngineTime: () => playbackService.getEngineTime(),
    setTransportTime: (t: number) => playbackService.setTransportTime(t),
    setLoudness: (v: number) => playbackService.setLoudness(v),
    reset: () => playbackService.reset(),
  }),
}));

vi.mock('../../recording/useRecordingService', () => ({
  useRecordingService: () => ({
    get isRecording() {
      return recordingService.signals.isRecording.value;
    },
    get isCountingIn() {
      return recordingService.signals.isCountingIn.value;
    },
    get isActivelyRecording() {
      return recordingService.isActivelyRecording();
    },
    get recordingState() {
      return recordingService.signals.recordingState.value;
    },
    arm: () => recordingService.arm(),
    startRecording: () => recordingService.startRecording(),
    stopRecording: () => recordingService.stopRecording(),
    getRecordingStartTime: () => recordingService.getRecordingStartTime(),
    isOverdubRecording: () => recordingService.isOverdubRecording(),
    getMicrophoneSource: () => recordingService.getMicrophoneSource(),
    getWorkletAnalyser: () => recordingService.getWorkletAnalyser(),
    reset: () => recordingService.reset(),
  }),
}));

vi.mock('../../tracks/useTrackService', () => ({
  useTrackService: () => ({
    retrieveAudioBuffer: mockRetrieveAudioBuffer,
    retrieveStartTime: mockRetrieveStartTime,
    getSignals: (id: string) => trackService.getSignals(id),
    get mutedTracks() {
      return trackService.signals.mutedTracks.value;
    },
  }),
}));

const TRACK_ID = 'track-spectrogram';

const defaultProps = {
  height: 128,
  pixelsPerSecond: 200,
  track: mockTrack({ trackId: TRACK_ID }),
};

beforeEach(() => {
  mockRetrieveAudioBuffer.mockReturnValue(undefined);
  mockRetrieveStartTime.mockReturnValue(0);
  mockAnalyse.mockClear();
  mockGetEntry.mockReturnValue(undefined);
  mockGetVisualizationData.mockReset().mockReturnValue(new Uint8Array(774));
  trackService.createSignals(TRACK_ID);
});

afterEach(() => {
  resetAllSignals();
});

it('renders without crashing', () => {
  render(<Spectrogram {...defaultProps} />);
});

it('renders a canvas element', () => {
  const { container } = render(<Spectrogram {...defaultProps} />);

  const canvas = container.querySelector('canvas');
  expect(canvas).toBeInTheDocument();
});

it('renders an overlay canvas for the piano roll', () => {
  const { container } = render(<Spectrogram {...defaultProps} />);

  const overlay = container.querySelector('.spectrogram__overlay');
  expect(overlay).toBeInTheDocument();
  expect(overlay?.tagName).toBe('CANVAS');
});

it('renders spectrogram container with correct opacity from volume signal', () => {
  trackService.getSignals(TRACK_ID)!.volume.value = 50;
  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  expect(spectrogram).toHaveStyle({ opacity: '0.50' });
});

it('renders full opacity at volume 100', () => {
  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  expect(spectrogram).toHaveStyle({ opacity: '1.00' });
});

it('renders zero opacity at volume 0', () => {
  trackService.getSignals(TRACK_ID)!.volume.value = 0;
  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  expect(spectrogram).toHaveStyle({ opacity: '0.00' });
});

it('triggers spectrogramCache.analyse when audio buffer exists and not cached', async () => {
  const audioBuffer = { duration: 5.0 } as AudioBuffer;
  mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);

  render(<Spectrogram {...defaultProps} />);

  await waitFor(() => {
    expect(mockAnalyse).toHaveBeenCalledWith(
      TRACK_ID,
      audioBuffer,
      defaultProps.track.color,
      // The active effects in chain order (none here), the four macro
      // amounts, then the echo's resolved delay time — unsynced here, so
      // the fixed default (spec 007 M4, #560).
      '[]:0:0:0:0:0.250',
      expect.any(Function),
    );
  });
});

it('uses cached entry without re-analysis', () => {
  const audioBuffer = { duration: 5.0 } as AudioBuffer;
  mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
  const cachedEntry = {
    data: {
      frequencyFrames: [],
      timeResolution: 0.025,
      frequencyBinCount: 2048,
      sampleRate: 44100,
      duration: 5.0,
    },
    tiles: [],
    analysisComplete: true,
  };
  mockGetEntry.mockReturnValue(cachedEntry);

  render(<Spectrogram {...defaultProps} />);

  expect(mockAnalyse).not.toHaveBeenCalled();
});

it('does not trigger analysis without audio buffer', () => {
  mockRetrieveAudioBuffer.mockReturnValue(undefined);

  render(<Spectrogram {...defaultProps} />);

  expect(mockAnalyse).not.toHaveBeenCalled();
});

describe('render-loop registration peekDirty (mawimbi#541)', () => {
  function getLatestRegistration(): TimelineRenderCallback {
    const calls = mockRegister.mock.calls;
    return calls[calls.length - 1]?.[0] as TimelineRenderCallback;
  }

  function makeCachedEntry(tiles: ImageBitmap[]) {
    return {
      data: {
        frequencyFrames: [],
        timeResolution: 0.025,
        frequencyBinCount: 2048,
        sampleRate: 44100,
        duration: 5.0,
      },
      tiles,
      analysisComplete: true,
    };
  }

  it('reports not dirty when there is no audio buffer yet (no tiles)', () => {
    mockRetrieveAudioBuffer.mockReturnValue(undefined);

    render(<Spectrogram {...defaultProps} />);

    expect(getLatestRegistration().peekDirty()).toBe(false);
  });

  it('settles to not-dirty after one draw for a track with tiles but zero melody notes', () => {
    // Regression test for the exact bug fixed in this PR: the
    // lastDrawnOverlayRef `noteCount` sentinel used to start at -1, so
    // `melodyNotes.length (0) !== noteCount (-1)` was permanently true for
    // any zero-note track, even after a real draw — defeating the render
    // loop's idle short-circuit forever, since `writeMelodyOverlay` (the
    // only place that would clear the sentinel) never runs at all when
    // there are no notes to draw. The first peekDirty() call is expected to
    // be true (nothing has been drawn yet); it's the one *after* a draw
    // that must go false and stay false.
    const audioBuffer = { duration: 5.0 } as AudioBuffer;
    mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
    mockGetEntry.mockReturnValue(makeCachedEntry([{} as ImageBitmap]));

    render(<Spectrogram {...defaultProps} />);
    expect(getLatestRegistration().peekDirty()).toBe(true);

    runRegisteredFrame();

    expect(getLatestRegistration().peekDirty()).toBe(false);
  });

  it('reports dirty once the cache entry lands a fresh tiles array (e.g. an effects-refresh commit)', () => {
    const audioBuffer = { duration: 5.0 } as AudioBuffer;
    mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
    mockGetEntry.mockReturnValue(makeCachedEntry([{} as ImageBitmap]));

    const { rerender } = render(<Spectrogram {...defaultProps} />);
    runRegisteredFrame();
    expect(getLatestRegistration().peekDirty()).toBe(false);

    mockGetEntry.mockReturnValue(makeCachedEntry([{} as ImageBitmap]));
    rerender(<Spectrogram {...defaultProps} />);

    expect(getLatestRegistration().peekDirty()).toBe(true);
  });

  it('settles to not-dirty after one draw for a track with onsets but no melody notes', () => {
    // The `onsetCount` sentinel has the same trap as `noteCount` above and
    // needs the same shape of proof (CLAUDE.md: a registration's peekDirty
    // must short-circuit on exactly the states its write declines to
    // handle). A track with onsets and no notes still draws — so the
    // sentinel must be cleared by that draw, not only by a melody draw.
    const audioBuffer = { duration: 5.0 } as AudioBuffer;
    mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
    mockGetEntry.mockReturnValue({
      ...makeCachedEntry([{} as ImageBitmap]),
      rhythm: { bpm: 120, confidence: 3, ticks: [], onsets: [1, 1.5, 2] },
    });

    render(<Spectrogram {...defaultProps} />);
    expect(getLatestRegistration().peekDirty()).toBe(true);

    runRegisteredFrame();

    expect(getLatestRegistration().peekDirty()).toBe(false);
  });

  it('reports dirty once rhythm onsets land on an already-drawn track', () => {
    const audioBuffer = { duration: 5.0 } as AudioBuffer;
    mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
    const tiles = [{} as ImageBitmap];
    mockGetEntry.mockReturnValue(makeCachedEntry(tiles));

    const { rerender } = render(<Spectrogram {...defaultProps} />);
    runRegisteredFrame();
    expect(getLatestRegistration().peekDirty()).toBe(false);

    // The same tiles array, so only the onsets can account for the change —
    // the rhythm round-trip lands well after the spectrogram's does.
    mockGetEntry.mockReturnValue({
      ...makeCachedEntry(tiles),
      rhythm: { bpm: 120, confidence: 3, ticks: [], onsets: [1, 1.5] },
    });
    rerender(<Spectrogram {...defaultProps} />);

    expect(getLatestRegistration().peekDirty()).toBe(true);
  });

  it('reports dirty when pixelsPerSecond changes', () => {
    const audioBuffer = { duration: 5.0 } as AudioBuffer;
    mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
    mockGetEntry.mockReturnValue(makeCachedEntry([{} as ImageBitmap]));

    const { rerender } = render(<Spectrogram {...defaultProps} />);
    runRegisteredFrame();
    expect(getLatestRegistration().peekDirty()).toBe(false);

    rerender(<Spectrogram {...defaultProps} pixelsPerSecond={400} />);

    expect(getLatestRegistration().peekDirty()).toBe(true);
  });
});

it('sets container height from duration and pixelsPerSecond', () => {
  const duration = 2.5;
  const audioBuffer = { duration } as AudioBuffer;
  mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);

  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  // containerHeight = duration * pixelsPerSecond = 2.5 * 200 = 500
  expect(spectrogram).toHaveStyle({ height: '500px' });
});

it('offsets container by startTime using marginBottom for inverted timeline', () => {
  const duration = 2.5;
  const startTime = 3.0;
  const audioBuffer = { duration } as AudioBuffer;
  mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
  mockRetrieveStartTime.mockReturnValue(startTime);

  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  // marginBottom = startTime * pixelsPerSecond = 3.0 * 200 = 600
  // Uses marginBottom (not marginTop) because the inverted timeline has
  // beginning at the bottom — startTime offsets from the bottom.
  expect(spectrogram).toHaveStyle({ marginBottom: '600px' });
});

it('has no margin offset for tracks starting at position zero', () => {
  const duration = 2.5;
  const audioBuffer = { duration } as AudioBuffer;
  mockRetrieveAudioBuffer.mockReturnValue(audioBuffer);
  mockRetrieveStartTime.mockReturnValue(0);

  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  expect(spectrogram).toHaveStyle({ marginBottom: '0px' });
});

describe('onset ticks in the overlay draw (spec 008 milestone 4)', () => {
  const DURATION = 5.0;
  const PPS = 200;
  const ONSETS = [1, 2.5];

  /**
   * Gives every canvas its own recording 2D context, so the overlay's
   * strokes can be read apart from the tile canvas's. jsdom's own
   * `getContext` returns null (and logs "not implemented"), which makes the
   * whole draw path unreachable without this.
   */
  function stubCanvasContexts() {
    const contexts = new WeakMap<HTMLCanvasElement, ReturnType<typeof make>>();
    const make = () => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      createLinearGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      globalCompositeOperation: '',
    });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
    ) {
      let context = contexts.get(this);
      if (!context) {
        context = make();
        contexts.set(this, context);
      }
      return context;
    } as unknown as typeof original;
    return {
      contextFor: (canvas: HTMLCanvasElement) => contexts.get(canvas),
      restore: () => {
        HTMLCanvasElement.prototype.getContext = original;
      },
    };
  }

  /**
   * The Ys of the marks the rhythm renderer put on the overlay canvas —
   * distinguished from the melody path (which never `fillRect`s) and from
   * the tile canvas by being read from the overlay's own context.
   */
  function tickYs(context: { fillRect: ReturnType<typeof vi.fn> }): number[] {
    return context.fillRect.mock.calls
      .filter((call) => call[2] === ONSET_TICK_LENGTH_PX)
      .map((call) => call[1] + ONSET_TICK_THICKNESS_PX / 2);
  }

  function renderWithOnsets(startTime: number) {
    mockRetrieveAudioBuffer.mockReturnValue({
      duration: DURATION,
    } as AudioBuffer);
    mockRetrieveStartTime.mockReturnValue(startTime);
    mockGetEntry.mockReturnValue({
      data: {
        frequencyFrames: [],
        timeResolution: 0.025,
        frequencyBinCount: 2048,
        sampleRate: 44100,
        duration: DURATION,
      },
      tiles: [{} as ImageBitmap],
      rhythm: { bpm: 120, confidence: 3, ticks: [], onsets: ONSETS },
      analysisComplete: true,
    });
    return render(<Spectrogram {...defaultProps} pixelsPerSecond={PPS} />);
  }

  it('draws a mark at each rail for every onset, at the track content’s own rows', () => {
    // The #484 class at the component level. `startTime` reaches the draw
    // twice — once through the container's `marginBottom` (which jsdom's
    // zero `offsetTop` collapses, exactly as a `startTime: 0` upload does in
    // the browser) and once as `drawOnsetTicks`' own offset — and the two
    // must cancel. Dropping either half alone shifts every mark on an
    // overdub by its whole start time, with nothing else to notice.
    const canvasStub = stubCanvasContexts();
    try {
      const { container } = renderWithOnsets(0);
      const overlay = container.querySelector(
        '.spectrogram__overlay',
      ) as HTMLCanvasElement;
      runRegisteredFrame();

      const context = canvasStub.contextFor(overlay)!;
      // Content at buffer time `t` occupies canvas row
      // `height − trackBase − t × pps`; here `trackBase` is 0 (the window is
      // 1000 px and the content is `5 s × 200 px/s`), so onset 1 s sits at
      // 800 and onset 2.5 s at 500. Two marks each: one rail, then the other.
      expect(tickYs(context)).toEqual([800, 800, 500, 500]);
    } finally {
      canvasStub.restore();
    }
  });

  it('places an overdub’s marks on the same rows as a track that starts at zero', () => {
    const canvasStub = stubCanvasContexts();
    try {
      const { container } = renderWithOnsets(3);
      const overlay = container.querySelector(
        '.spectrogram__overlay',
      ) as HTMLCanvasElement;
      runRegisteredFrame();

      // Same rows as the `startTime: 0` case above: the offset belongs to
      // the container, and the renderer must not add it a second time.
      expect(tickYs(canvasStub.contextFor(overlay)!)).toEqual([
        800, 800, 500, 500,
      ]);
    } finally {
      canvasStub.restore();
    }
  });
});

it('sets container height to zero when no audio buffer', () => {
  mockRetrieveAudioBuffer.mockReturnValue(undefined);

  const { container } = render(<Spectrogram {...defaultProps} />);

  const spectrogram = container.querySelector('.spectrogram');
  expect(spectrogram).toHaveStyle({ height: '0px' });
});

describe('recording mode', () => {
  const RECORDING_TRACK_ID = '__recording__';
  const recordingTrack = mockTrack({
    trackId: RECORDING_TRACK_ID,
    color: { r: 77, g: 238, b: 234 },
  });

  const recordingProps = {
    height: 128,
    pixelsPerSecond: 200,
    track: recordingTrack,
    isRecordingTrack: true,
  };

  beforeEach(() => {
    trackService.createSignals(RECORDING_TRACK_ID);
  });

  it('renders without crashing in recording mode', () => {
    render(<Spectrogram {...recordingProps} />);
  });

  it('does not retrieve audio buffer in recording mode', () => {
    render(<Spectrogram {...recordingProps} />);

    expect(mockRetrieveAudioBuffer).not.toHaveBeenCalled();
  });

  it('does not trigger cache analysis in recording mode', () => {
    render(<Spectrogram {...recordingProps} />);

    expect(mockAnalyse).not.toHaveBeenCalled();
  });

  it('sets initial container height to zero in recording mode', () => {
    const { container } = render(<Spectrogram {...recordingProps} />);

    const spectrogram = container.querySelector('.spectrogram');
    expect(spectrogram).toHaveStyle({ height: '0px' });
  });

  it('offsets container by recording start time during overdub', () => {
    recordingService.arm();
    recordingService.startRecording();
    vi.spyOn(playbackService, 'getEngineTime').mockReturnValue(5.0);
    vi.spyOn(recordingService, 'isOverdubRecording').mockReturnValue(true);
    mockGetVisualizationData.mockReturnValue(new Uint8Array(774).fill(128));

    const mockCtx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      globalCompositeOperation: 'source-over' as string,
      fillStyle: '' as string,
      canvas: { width: 800, height: 128 },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as never,
    );

    vi.spyOn(recordingService, 'getRecordingStartTime').mockReturnValue(3.0);

    const { container } = render(<Spectrogram {...recordingProps} />);

    runRegisteredFrame();

    const spectrogram = container.querySelector('.spectrogram');
    // marginBottom = recordingStartTime * pixelsPerSecond = 3.0 * 200 = 600
    expect(spectrogram).toHaveStyle({ marginBottom: '600px' });

    vi.restoreAllMocks();
  });

  it('renders live spectrogram using engine time even when transport signal is stale', () => {
    // Simulates the first-recording bug: the Scrubber animation loop only
    // runs when playbackState is 'playing', but during the first recording
    // from position 0 playback.play() is never called (no count-in lead-in).
    // The transportTime signal stays at 0 while the transport engine is
    // actually advancing.  The spectrogram must read the engine time
    // directly so it renders regardless of the signal state.

    recordingService.arm();
    recordingService.startRecording();
    // Do NOT call playbackService.setTransportTime() — signal stays at 0
    vi.spyOn(playbackService, 'getEngineTime').mockReturnValue(2.0);
    vi.spyOn(recordingService, 'isOverdubRecording').mockReturnValue(true);
    mockGetVisualizationData.mockReturnValue(new Uint8Array(774).fill(128));

    const mockCtx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      globalCompositeOperation: 'source-over' as string,
      fillStyle: '' as string,
      canvas: { width: 800, height: 128 },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as never,
    );

    vi.spyOn(recordingService, 'getRecordingStartTime').mockReturnValue(0);

    const { container } = render(<Spectrogram {...recordingProps} />);

    runRegisteredFrame();

    const spectrogram = container.querySelector('.spectrogram');
    // elapsed = getEngineTime() - 0 = 2.0, height = 2.0 * 200 = 400
    expect(spectrogram).toHaveStyle({ height: '400px' });

    vi.restoreAllMocks();
  });

  it('updates container height based on elapsed recording time', () => {
    recordingService.arm();
    recordingService.startRecording();
    vi.spyOn(playbackService, 'getEngineTime').mockReturnValue(2.0);
    vi.spyOn(recordingService, 'isOverdubRecording').mockReturnValue(true);
    mockGetVisualizationData.mockReturnValue(new Uint8Array(774).fill(128));

    const mockCtx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      globalCompositeOperation: 'source-over' as string,
      fillStyle: '' as string,
      canvas: { width: 800, height: 128 },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as never,
    );

    vi.spyOn(recordingService, 'getRecordingStartTime').mockReturnValue(0);

    const { container } = render(<Spectrogram {...recordingProps} />);

    runRegisteredFrame();

    const spectrogram = container.querySelector('.spectrogram');
    // elapsed = 2.0 - 0 = 2.0, height = 2.0 * 200 = 400
    expect(spectrogram).toHaveStyle({ height: '400px' });

    vi.restoreAllMocks();
  });
});
