// AudioService — bootstraps the Tone.js audio context and creates the
// sub-services that encapsulate different audio engine concerns.
//
// PlaybackService, RecordingService, and TrackService each own their
// slice of the audio engine. AudioService ties them together and
// provides the shared Tone.js context and transport.

import { effect } from '@preact/signals-react';
import * as Tone from 'tone';
import PlaybackService from '../playback/PlaybackService';
import RecordingService from '../recording/RecordingService';
import TrackService from '../tracks/TrackService';
import InstrumentClassificationService from '../classification/InstrumentClassificationService';
import TranscriptionService from '../transcription/TranscriptionService';
import AnalysisWorkerClient from '../analysis/AnalysisWorkerClient';
import { hasActivePreviewOverlay } from '../analysis/previewOverlayRegistry';
import TrackAnalysisCache from '../analysis/TrackAnalysisCache';
import { logDropouts, readDropouts, type Dropouts } from './dropouts';

// Reduce scheduling lookahead from the default 0.1s to 0.05s for lower
// recording latency while keeping enough headroom to avoid scheduling glitches
// with many concurrent players (Tone.js issue #711).
const RECORDING_LOOK_AHEAD = 0.05;

function startAudioContext(
  resolve: () => void,
  reject: () => void,
  event: Event,
): void {
  event.preventDefault();
  event.stopPropagation();
  Tone.start().then(resolve).catch(reject);
}

class AudioService {
  readonly playbackService: PlaybackService;
  readonly recordingService: RecordingService;
  readonly trackService: TrackService;
  readonly classificationService: InstrumentClassificationService;
  readonly transcriptionService: TranscriptionService;
  readonly trackAnalysis: TrackAnalysisCache;
  readonly analysisWorker: AnalysisWorkerClient;

  private readonly nativeContext: AudioContext;

  private static instance: AudioService;

  private constructor() {
    const transport = Tone.getTransport();
    const context = Tone.getContext();

    const nativeContext = getNativeContext(context);
    this.nativeContext = nativeContext;
    logDropouts(nativeContext);
    this.playbackService = new PlaybackService(
      transport,
      // Read each time: the browser revises its estimate while it plays.
      () => context.lookAhead + (nativeContext.outputLatency || 0),
    );
    this.recordingService = new RecordingService(transport, context);
    this.trackService = new TrackService(context);
    this.classificationService = new InstrumentClassificationService();
    this.transcriptionService = new TranscriptionService();
    this.trackAnalysis = new TrackAnalysisCache();
    this.analysisWorker = new AnalysisWorkerClient();

    // A sound that drops out of a recording is lost, an analysis can wait.
    effect(() => {
      const isRecording = this.recordingService.isTransportLocked();
      for (const analyser of [
        this.analysisWorker,
        this.classificationService,
        this.transcriptionService,
      ]) {
        if (isRecording) analyser.hold();
        else analyser.release();
      }
    });

    // Fire-and-forget classification when a track is created
    this.trackService.setOnTrackCreated((trackId, audioBuffer) => {
      this.classificationService.classify(trackId, audioBuffer).catch(() => {
        // Classification failure is non-critical — silently ignored
      });
    });

    // Attempt to initialize the AudioWorklet-based recorder for
    // sample-accurate capture. Falls back to Tone.Recorder silently.
    this.recordingService.initializeWorkletRecorder();

    // e2e verification bridge (mawimbi#480) — see global.d.ts for scope.
    if (import.meta.env.DEV) {
      window.__mawimbi = {
        trackAnalysis: this.trackAnalysis,
        playback: this.playbackService,
        previewOverlay: { hasOverlay: hasActivePreviewOverlay },
        // Reports the process-global Tone context's class name (mawimbi#554)
        // — 'OfflineContext' here means something stranded the global on a
        // defunct offline context (see renderTrackOffline.ts's module
        // comment); the live app context is always a plain 'Context'. e2e's
        // only way to observe this without reaching into Tone internals.
        debugGetGlobalContextName: () => Tone.getContext().name,
      };
    }
  }

  static getInstance(): AudioService {
    if (!AudioService.instance) {
      // Configure the Tone.js context before creating any audio nodes so
      // they share the same context as Tone.getTransport(). Without this,
      // nodes end up on the default context while getTransport() resolves
      // to the custom context. Transport.start() only resumes its own
      // context, so the default context stays suspended and the Recorder's
      // MediaStreamDestination produces no audio data.
      Tone.setContext(
        new Tone.Context({
          latencyHint: 'interactive',
          lookAhead: RECORDING_LOOK_AHEAD,
        }),
      );
      AudioService.instance = new AudioService();
    }
    return AudioService.instance;
  }

  static startAudio(clickElement = window): Promise<void> {
    return new Promise((resolve, reject) => {
      clickElement.addEventListener(
        'click',
        (event) => startAudioContext(resolve, reject, event),
        { once: true },
      );
    });
  }

  getDropouts(): Dropouts | null {
    return readDropouts(this.nativeContext);
  }

  getDestination(): Tone.ToneAudioNode {
    return Tone.getDestination();
  }
}

// Tone's `rawContext` is a wrapper. It has no `outputLatency`, and its nodes
// cannot be connected to native ones (CLAUDE.md, "Tone.js context").
function getNativeContext(context: Tone.BaseContext): AudioContext {
  const wrapper = context.rawContext as AudioContext & {
    _nativeContext?: AudioContext;
  };
  return wrapper._nativeContext ?? wrapper;
}

export default AudioService;
