// RecordingService — owns the recording state machine, microphone, and recorder.
//
// State machine: idle → armed → recording → idle
//
// Supports two recording backends:
//   1. AudioWorklet-based (WorkletRecorder) — sample-accurate PCM capture on
//      the audio thread, no MediaRecorder encoding delay.
//   2. Tone.Recorder (MediaRecorder) — fallback when AudioWorklet is
//      unavailable or initialization fails.
//
// Call initializeWorkletRecorder() once at startup to attempt the worklet
// path. If it fails, the service falls back to Tone.Recorder.

import * as Tone from 'tone';
import { computed, signal, type ReadonlySignal } from '@preact/signals-react';
import MicrophoneService, {
  DEFAULT_MONITOR_VOLUME,
  exceedsMonitorLatencyThreshold,
} from './MicrophoneService';
import LatencyCompensation from './LatencyCompensation';
import WorkletRecorder from './WorkletRecorder';
import encodeWav from '../../shared/encodeWav';
import {
  startTransport,
  type StartableTransport,
} from '../playback/startTransport';
import {
  createMagnitudeSource,
  type MagnitudeSource,
} from '../analysis/magnitudeSource';

export type RecordingState = 'idle' | 'armed' | 'recording';

type Transport = StartableTransport & {
  stop: () => void;
  pause: () => void;
  seconds: number;
  state: string;
};

type Context = {
  decodeAudioData: (arrayBuffer: ArrayBuffer) => Promise<AudioBuffer>;
  lookAhead: number;
  rawContext: AudioContext | OfflineAudioContext;
  sampleRate: number;
};

export type OverdubResult = {
  audioBuffer: AudioBuffer;
  arrayBuffer: ArrayBuffer;
  startTime: number;
};

class RecordingService {
  // --- Private signals (only the service writes these) ---

  private readonly _recordingState = signal<RecordingState>('idle');
  private readonly _isCountingIn = signal(false);
  private readonly _isRecording: ReadonlySignal<boolean>;
  // Input monitoring (spec 005 Decision 3): off by default each session
  // (no persistence) — the initial signal value already satisfies that,
  // since RecordingService is a singleton for the page's lifetime.
  private readonly _isMonitoring = signal(false);
  private readonly _monitorVolume = signal(DEFAULT_MONITOR_VOLUME);

  // --- Narrow channel for reactive consumers (hooks) ---

  readonly signals: {
    readonly recordingState: ReadonlySignal<RecordingState>;
    readonly isCountingIn: ReadonlySignal<boolean>;
    readonly isRecording: ReadonlySignal<boolean>;
    readonly isMonitoring: ReadonlySignal<boolean>;
    readonly monitorVolume: ReadonlySignal<number>;
  };

  private readonly microphone: MicrophoneService;
  readonly latencyCompensation: LatencyCompensation;

  private fallbackRecorder: Tone.Recorder | null = null;
  private workletRecorder: WorkletRecorder | null = null;
  // Native MediaStreamSourceNode used to bridge the microphone stream to the
  // AudioWorklet recorder. Created on the native AudioContext (bypassing
  // standardized-audio-context) so the worklet node can be connected without
  // triggering node registry errors. Cleaned up when recording stops.
  private nativeSourceNode: MediaStreamAudioSourceNode | null = null;
  // The actual native browser AudioContext, extracted from Tone.js's
  // standardized-audio-context wrapper. Needed to create native audio nodes
  // that can connect to the native AudioWorkletNode without triggering
  // standardized-audio-context's node registry errors.
  // See https://github.com/Tonejs/Tone.js/issues/712.
  private nativeAudioContext: AudioContext | null = null;
  private transport: Transport;
  private context: Context;
  private recordingStartTime: number | null = null;

  constructor(transport: Transport, context: Context) {
    this.transport = transport;
    this.context = context;
    this.microphone = new MicrophoneService();
    this.latencyCompensation = new LatencyCompensation(
      context.rawContext,
      context.lookAhead,
    );
    this._isRecording = computed(
      () => this._recordingState.value !== 'idle' || this._isCountingIn.value,
    );
    this.signals = {
      recordingState: this._recordingState,
      isCountingIn: this._isCountingIn,
      isRecording: this._isRecording,
      isMonitoring: this._isMonitoring,
      monitorVolume: this._monitorVolume,
    };
  }

  // --- Plain getters for non-reactive consumers (tests, workflows) ---

  get recordingState(): RecordingState {
    return this._recordingState.value;
  }

  get isCountingIn(): boolean {
    return this._isCountingIn.value;
  }

  get isRecording(): boolean {
    return this._isRecording.value;
  }

  get isMonitoring(): boolean {
    return this._isMonitoring.value;
  }

  get monitorVolume(): number {
    return this._monitorVolume.value;
  }

  // --- State machine transitions ---

  arm(): void {
    if (this._recordingState.value !== 'idle') return;
    this._recordingState.value = 'armed';
  }

  disarm(): void {
    if (this._recordingState.value !== 'armed') return;
    this._recordingState.value = 'idle';
  }

  startRecording(): void {
    if (this._recordingState.value !== 'armed') return;
    this._recordingState.value = 'recording';
  }

  stopRecording(): void {
    if (this._recordingState.value !== 'recording') return;
    this._recordingState.value = 'idle';
  }

  toggleArm(): void {
    if (this._recordingState.value === 'idle') {
      this.arm();
    } else if (this._recordingState.value === 'armed') {
      this.disarm();
    }
    // If recording, toggleArm is a no-op — use stopRecording instead
  }

  // --- Count-in helpers ---

  startCountIn(): void {
    this._isCountingIn.value = true;
  }

  stopCountIn(): void {
    this._isCountingIn.value = false;
  }

  // --- Derived queries ---

  isIdle(): boolean {
    return this._recordingState.value === 'idle';
  }

  isArmed(): boolean {
    return this._recordingState.value === 'armed';
  }

  isActivelyRecording(): boolean {
    return this._recordingState.value === 'recording';
  }

  // True when the transport should be locked from user playback control
  // (during count-in or active recording).
  isTransportLocked(): boolean {
    return (
      this._recordingState.value === 'recording' || this._isCountingIn.value
    );
  }

  // --- Microphone management ---

  async prepareMicrophone(): Promise<void> {
    if (!this.microphone.isOpen) {
      await this.microphone.open();
    }
  }

  closeMicrophone(): void {
    if (this.microphone.isOpen) {
      this.closeMicrophoneAndResetMonitoring();
    }
  }

  // MicrophoneService.close() tears down the monitor connection; mirror
  // that here so the isMonitoring signal (which the drawer reads) never
  // reports "on" for a routing that no longer exists.
  private closeMicrophoneAndResetMonitoring(): void {
    this.microphone.close();
    this._isMonitoring.value = false;
  }

  // --- Input monitoring (spec 005 Decision 3) ---

  enableMonitoring(): void {
    this.microphone.enableMonitoring();
    this._isMonitoring.value = true;
  }

  disableMonitoring(): void {
    this.microphone.disableMonitoring();
    this._isMonitoring.value = false;
  }

  setMonitorVolume(value: number): void {
    this._monitorVolume.value = value;
    this.microphone.setMonitorVolume(value);
  }

  // True when the measured round-trip latency is high enough that
  // monitoring is likely to feel noticeably delayed (#171's threshold).
  shouldWarnMonitoringLatency(): boolean {
    return exceedsMonitorLatencyThreshold(this.estimateRoundTripLatency());
  }

  // Live analysis of the open microphone for String mode's ribbon. It has its
  // own native source node, like the recorder, so neither disturbs the other.
  // Null until the microphone is open.
  async createMagnitudeSource(): Promise<MagnitudeSource | null> {
    const { stream } = this.microphone;
    if (!stream) return null;
    return createMagnitudeSource(stream, this.getNativeContext());
  }

  getLoudness(): number {
    return this.microphone.getLoudness();
  }

  getMicrophoneSource(): Tone.ToneAudioNode {
    return this.microphone.source;
  }

  // --- WorkletRecorder initialization ---

  // Attempt to initialize the AudioWorklet-based recorder. Call once at
  // startup. Falls back to Tone.Recorder, with a warning, on failure.
  async initializeWorkletRecorder(): Promise<void> {
    try {
      const rawContext = this.context.rawContext as AudioContext;
      if (!rawContext.audioWorklet) return;
      // Tone.js v14+ uses standardized-audio-context, whose rawContext is a
      // wrapper — not the native browser AudioContext. The wrapper's internal
      // node registry breaks when connecting AudioWorkletNode instances.
      // Extract the actual native AudioContext via the private _nativeContext
      // field so all worklet-path nodes are native and bypass the registry.
      // See https://github.com/Tonejs/Tone.js/issues/712.
      const nativeCtx = this.getNativeContext();
      this.nativeAudioContext = nativeCtx;
      const wr = new WorkletRecorder(nativeCtx);
      await wr.initialize();
      this.workletRecorder = wr;
    } catch (error) {
      // AudioWorklet not supported or module failed to load — keep using
      // Tone.Recorder as fallback.
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[recording] No worklet recorder: ${reason}`);
      this.workletRecorder = null;
      this.nativeAudioContext = null;
    }
  }

  get isWorkletRecorderAvailable(): boolean {
    return this.workletRecorder !== null;
  }

  // --- Overdub recording ---

  async startOverdubRecording(): Promise<void> {
    if (!this.microphone.isOpen) {
      await this.microphone.open();
    }

    // Capture transport position before starting. Tone adds up fractions, so
    // after a stop it can read just below zero, and no player starts there:
    // the take would be lost.
    this.recordingStartTime = Math.max(0, this.transport.seconds);

    if (this.workletRecorder && this.nativeAudioContext) {
      // Connect microphone to worklet via a native MediaStreamSourceNode.
      // MicrophoneService exposes the raw MediaStream acquired with
      // low-latency constraints. We create a native source node on the
      // native AudioContext and connect it to the native AudioWorkletNode,
      // bypassing standardized-audio-context entirely for the recording path.
      const stream = this.microphone.stream!;
      this.nativeSourceNode =
        this.nativeAudioContext.createMediaStreamSource(stream);
      this.nativeSourceNode.connect(this.workletRecorder.input);
      this.workletRecorder.start();
      startTransport(this.transport);
    } else {
      const recorder = this.getFallbackRecorder();
      this.microphone.connect(recorder);
      // Start recorder first (has startup delay), then Transport
      await recorder.start();
      startTransport(this.transport);
    }
  }

  async stopOverdubRecording(): Promise<OverdubResult> {
    // Transport.stop() (not pause) ensures the next Transport.start() is a
    // fresh start. Synced players created after Transport.pause() don't
    // trigger on resume because they were never "playing" before the pause.
    this.transport.stop();

    const startTime = this.recordingStartTime ?? 0;
    this.recordingStartTime = null;

    // Position transport at the recording start immediately after stop,
    // before any async operations. The timeline's playback loop reads
    // transport.seconds on every frame — without this, it would briefly
    // see seconds=0 (the post-stop default) and jump the scroll position
    // to the beginning during the async gap.
    this.transport.seconds = startTime;

    const compensation = this.latencyCompensation.getTotalCompensation();

    if (this.workletRecorder) {
      const rawBuffer = await this.workletRecorder.stop();
      // Clean up native source node before closing the microphone
      if (this.nativeSourceNode) {
        this.nativeSourceNode.disconnect();
        this.nativeSourceNode = null;
      }
      this.closeMicrophoneAndResetMonitoring();

      // Trim leading latency samples so the recording aligns with the
      // transport timeline. Without this, the overdub is shifted forward
      // by the round-trip latency (output + base + look-ahead + input).
      const audioBuffer = this.latencyCompensation.trimBuffer(
        rawBuffer,
        compensation,
      );
      const arrayBuffer = this.encodeTake(audioBuffer);

      return { audioBuffer, arrayBuffer, startTime };
    }

    const blob = await this.getFallbackRecorder().stop();
    this.closeMicrophoneAndResetMonitoring();

    const rawArrayBuffer = await blob.arrayBuffer();
    const rawBuffer = await this.context.decodeAudioData(rawArrayBuffer);

    // Trim leading latency samples so the recording aligns with the
    // transport timeline.
    const audioBuffer = this.latencyCompensation.trimBuffer(
      rawBuffer,
      compensation,
    );
    // Re-encode from the trimmed buffer when trimming occurred, otherwise
    // keep the original encoded bytes.
    const arrayBuffer =
      audioBuffer !== rawBuffer ? this.encodeTake(audioBuffer) : rawArrayBuffer;

    return { audioBuffer, arrayBuffer, startTime };
  }

  // Ends a take without keeping it, and lets go of the microphone.
  discardRecording(): void {
    if (this.isOverdubRecording()) {
      const stopped = this.workletRecorder
        ? this.workletRecorder.stop()
        : this.getFallbackRecorder().stop();
      Promise.resolve(stopped).catch(() => {
        // Nothing was wanted from it.
      });
    }
    this.nativeSourceNode?.disconnect();
    this.nativeSourceNode = null;
    this.recordingStartTime = null;
    this.closeMicrophone();
    this.reset();
  }

  isOverdubRecording(): boolean {
    if (this.workletRecorder) {
      return this.workletRecorder.state === 'started';
    }
    return this.fallbackRecorder?.state === 'started';
  }

  // Made when it is needed. It throws where there is no MediaRecorder, and at
  // startup that would keep the whole app from opening.
  private getFallbackRecorder(): Tone.Recorder {
    this.fallbackRecorder ??= new Tone.Recorder();
    return this.fallbackRecorder;
  }

  getRecordingStartTime(): number {
    return this.recordingStartTime ?? 0;
  }

  estimateRoundTripLatency(): number {
    return this.latencyCompensation.getTotalCompensation();
  }

  // --- Reset ---

  reset(): void {
    this._recordingState.value = 'idle';
    this._isCountingIn.value = false;
  }

  // What is stored has to be a file that decodeAudioData can read: bare samples
  // are silent after the next reload.
  private encodeTake(audioBuffer: AudioBuffer): ArrayBuffer {
    const channels = Array.from(
      { length: audioBuffer.numberOfChannels },
      (_, channel) => audioBuffer.getChannelData(channel),
    );
    return encodeWav(channels, audioBuffer.sampleRate);
  }

  private getNativeContext(): AudioContext {
    const rawContext = this.context.rawContext as AudioContext;
    const { _nativeContext: nativeContext } = rawContext as AudioContext & {
      _nativeContext?: AudioContext;
    };
    return nativeContext ?? rawContext;
  }
}

export default RecordingService;
