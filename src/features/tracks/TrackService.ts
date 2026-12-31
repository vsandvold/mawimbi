// TrackService — owns track creation, per-track signals, and the mixer.
//
// Encapsulates MixerService (TrackPlayer + Tone.Channel chains) and the
// audio source repository. Per-track volume/mute/solo signals are synced
// to the mixer channels automatically via effects, so consumers never
// need to bridge signals to the audio engine themselves.

import { v4 as uuidv4 } from 'uuid';
import {
  computed,
  effect,
  signal,
  type ReadonlySignal,
  type Signal,
} from '@preact/signals-react';
import {
  EFFECT_ORDER,
  DEFAULT_EFFECT_AMOUNTS,
  type EffectAmounts,
  type EffectId,
} from './EffectsChain';
import { getClipEnd, getClips, type Clip } from './clips';
import {
  type CurvePoint,
  NO_CURVE_POINTS,
  type TrackCurvePoints,
} from './curves';
import { type ClipSound } from './playClips';
import { type NoteSound } from './soundNote';
import { type EchoSync } from './echoSync';
import KeptRenders from './KeptRenders';
import { LoudnessNormalizer } from './LoudnessNormalizer';
import MixerService, { type AudioChannel } from './MixerService';
import { ORIGINAL_PITCH } from './pitch';
import TrackPieces, { type PiecesState } from './TrackPieces';
import TrackPitch, { type PitchState } from './TrackPitch';
import { DEFAULT_VOLUME, type Track, type TrackId } from './types';

export type TrackSignals = {
  volume: Signal<number>;
  mute: Signal<boolean>;
  solo: Signal<boolean>;
  effects: Record<EffectId, Signal<number>>;
  // Resolved subdivision + BPM, or null for the fixed delay (spec 007 M4,
  // #560). Resolved rather than raw so the audio engine never has to know
  // what a confident tempo is; `resolveEchoSync` owns that judgement.
  echoSync: Signal<EchoSync | null>;
};

export type TrackCreationResult = {
  trackId: string;
  initialVolume: number;
  /** Length of the recording in seconds. */
  duration: number;
};

type AudioSource = {
  id: string;
  audioBuffer: AudioBuffer;
  normalizationGainDb: number;
  initialVolume: number;
  startTime: number;
};

type Context = {
  decodeAudioData: (arrayBuffer: ArrayBuffer) => Promise<AudioBuffer>;
};

type TrackCreatedCallback = (trackId: string, audioBuffer: AudioBuffer) => void;

// The project's persisted per-track mixer/effects settings, if the user
// ever changed them from defaults — read by restoreTrack to seed the live
// signals with the user's settings instead of dry/loudness-normalized
// defaults on page reload or undo-delete restore.
export type TrackPersistedControls = {
  effects?: EffectAmounts;
  echoSync?: EchoSync | null;
  volume?: number;
  mute?: boolean;
  solo?: boolean;
  pitchSemitones?: number;
  isVoice?: boolean;
  clips?: Clip[];
};

class TrackService {
  private readonly mixer: MixerService;

  // --- Private signals (only the service writes these) ---

  /** Also of tracks whose sound is still to be loaded. */
  private readonly curves = new Map<TrackId, TrackCurvePoints>();
  private readonly _mutedTracks: ReadonlySignal<TrackId[]>;
  private readonly _mixEffects = signal<EffectAmounts>(DEFAULT_EFFECT_AMOUNTS);

  // --- Narrow channel for reactive consumers (hooks) ---

  readonly signals: {
    /** As they sound now, also while a slider is dragged. */
    readonly mixEffects: ReadonlySignal<EffectAmounts>;
    readonly mutedTracks: ReadonlySignal<TrackId[]>;
    readonly pitch: (
      trackId: TrackId,
    ) => ReadonlySignal<PitchState> | undefined;
    readonly pieces: (
      trackId: TrackId,
    ) => ReadonlySignal<PiecesState> | undefined;
  };

  private context: Context;
  private audioSourceRepository: AudioSourceRepository;
  private signalStore = new Map<TrackId, TrackSignals>();
  private effectDisposers = new Map<TrackId, Array<() => void>>();
  private pitches = new Map<TrackId, TrackPitch>();
  private pieces = new Map<TrackId, TrackPieces>();
  private renders = new Map<TrackId, KeptRenders>();
  private onTrackCreated: TrackCreatedCallback | null = null;

  // Counts resets. Decoding takes a while, and what was begun before a reset
  // belongs to a project that is no longer open.
  private resetCount = 0;

  // Bumped on every store mutation so computed signals that depend on the
  // store's membership (e.g. mutedTracks) know to re-evaluate.
  private storeVersion = signal(0);

  // See setAlone.
  private readonly _aloneTrackId = signal<TrackId | null>(null);

  constructor(context: Context) {
    this.context = context;
    this.audioSourceRepository = new AudioSourceRepository();
    this.mixer = new MixerService();
    this._mutedTracks = computed(() => {
      // Subscribe to store membership changes
      void this.storeVersion.value;

      const allIds = Array.from(this.signalStore.keys());
      const hasSolo = allIds.some((id) => this.signalStore.get(id)!.solo.value);
      return allIds.filter((id) => {
        const s = this.signalStore.get(id)!;
        return s.mute.value || (hasSolo && !s.solo.value);
      });
    });
    this.signals = {
      mixEffects: this._mixEffects,
      mutedTracks: this._mutedTracks,
      pitch: (trackId) => {
        // A track that comes back by undo has a new one.
        void this.storeVersion.value;
        return this.pitches.get(trackId)?.state;
      },
      pieces: (trackId) => {
        void this.storeVersion.value;
        return this.pieces.get(trackId)?.state;
      },
    };
  }

  // --- Plain getter for non-reactive consumers (tests, workflows) ---

  get mutedTracks(): TrackId[] {
    return this._mutedTracks.value;
  }

  get mixEffects(): EffectAmounts {
    return this._mixEffects.value;
  }

  // --- Effects of the whole mix ---

  setMixEffects(amounts: EffectAmounts): void {
    this._mixEffects.value = amounts;
    this.mixer.setMixEffects(amounts);
  }

  setMixCurve(points: readonly CurvePoint[]): void {
    this.mixer.setMixCurve(points);
  }

  // --- One track alone ---

  // For editing it. Only this track is heard, also if it is muted,
  // until `null` brings back the mix. What the user has set in the mixer is
  // not touched.
  setAlone(trackId: TrackId | null): void {
    this._aloneTrackId.value = trackId;
  }

  // --- Lifecycle hooks ---

  setOnTrackCreated(callback: TrackCreatedCallback): void {
    this.onTrackCreated = callback;
  }

  // --- Track creation ---

  private async decode(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    const { resetCount } = this;
    const audioBuffer = await this.context.decodeAudioData(arrayBuffer);
    if (resetCount !== this.resetCount) {
      throw new Error('The project was closed before the track was added');
    }
    return audioBuffer;
  }

  async createTrack(arrayBuffer: ArrayBuffer): Promise<TrackCreationResult> {
    const audioBuffer = await this.decode(arrayBuffer);
    const trackId = uuidv4();
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource({
      id: trackId,
      audioBuffer,
      normalizationGainDb,
      initialVolume,
      startTime: 0,
    });

    this.createSignals(trackId, initialVolume);
    this.onTrackCreated?.(trackId, audioBuffer);

    return { trackId, initialVolume, duration: audioBuffer.duration };
  }

  createRecordedTrack(
    audioBuffer: AudioBuffer,
    startTime: number,
  ): TrackCreationResult {
    const trackId = uuidv4();
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource({
      id: trackId,
      audioBuffer,
      normalizationGainDb,
      initialVolume,
      startTime,
    });

    this.createSignals(trackId, initialVolume);
    this.onTrackCreated?.(trackId, audioBuffer);

    return { trackId, initialVolume, duration: audioBuffer.duration };
  }

  // Restores a track from persisted audio data using a known track ID.
  // Unlike createTrack(), this does not generate a new ID. `persisted`
  // carries the project's persisted per-track settings (if any) so the
  // restored signals start at the user's settings instead of dry/
  // loudness-normalized defaults.
  async restoreTrack(
    trackId: string,
    arrayBuffer: ArrayBuffer,
    startTime: number,
    persisted?: TrackPersistedControls,
  ): Promise<TrackCreationResult> {
    const audioBuffer = await this.decode(arrayBuffer);
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource(
      {
        id: trackId,
        audioBuffer,
        normalizationGainDb,
        initialVolume,
        startTime,
      },
      persisted?.pitchSemitones,
      persisted?.clips,
      persisted?.isVoice,
    );

    this.createSignals(
      trackId,
      persisted?.volume ?? initialVolume,
      persisted?.effects,
      persisted?.mute,
      persisted?.solo,
      persisted?.echoSync,
    );
    this.onTrackCreated?.(trackId, audioBuffer);

    return { trackId, initialVolume, duration: audioBuffer.duration };
  }

  // --- Track signal management ---

  createSignals(
    trackId: TrackId,
    initialVolume?: number,
    effects?: EffectAmounts,
    mute?: boolean,
    solo?: boolean,
    echoSync?: EchoSync | null,
  ): TrackSignals {
    const initialEffects = effects ?? DEFAULT_EFFECT_AMOUNTS;
    const signals: TrackSignals = {
      volume: signal(initialVolume ?? DEFAULT_VOLUME),
      mute: signal(mute ?? false),
      solo: signal(solo ?? false),
      effects: {
        crush: signal(initialEffects.crush),
        space: signal(initialEffects.space),
        echo: signal(initialEffects.echo),
        tone: signal(initialEffects.tone),
      },
      echoSync: signal(echoSync ?? null),
    };
    this.signalStore.set(trackId, signals);
    this.storeVersion.value++;

    // Sync signals → mixer channel automatically
    const channel = this.mixer.retrieveChannel(trackId);
    if (channel) {
      this.setupChannelSync(trackId, signals, channel);
    }

    return signals;
  }

  getSignals(trackId: TrackId): TrackSignals | undefined {
    return this.signalStore.get(trackId);
  }

  disposeSignals(trackId: TrackId): void {
    this.disposeSyncEffects(trackId);
    this.signalStore.delete(trackId);
    this.storeVersion.value++;
  }

  signalKeys(): IterableIterator<TrackId> {
    return this.signalStore.keys();
  }

  // --- Track retrieval ---

  retrieveAudioBuffer(trackId: string): AudioBuffer | undefined {
    return this.audioSourceRepository.get(trackId)?.audioBuffer;
  }

  /** Memory that decoded sound takes, with what is rendered for the pitch. */
  getSoundBytes(): number {
    const buffers = new Set<AudioBuffer>();
    for (const trackId of this.signalStore.keys()) {
      const original = this.retrieveAudioBuffer(trackId);
      const played = this.retrieveSound(trackId);
      if (original) buffers.add(original);
      if (played) buffers.add(played.recording);
      played?.pieces.forEach((piece) => buffers.add(piece));
    }
    return [...buffers].reduce(
      (sum, { length, numberOfChannels }) =>
        sum + length * numberOfChannels * Float32Array.BYTES_PER_ELEMENT,
      0,
    );
  }

  retrieveNormalizationGainDb(trackId: string): number {
    return this.audioSourceRepository.get(trackId)?.normalizationGainDb ?? 0;
  }

  retrieveInitialVolume(trackId: string): number | undefined {
    return this.audioSourceRepository.get(trackId)?.initialVolume;
  }

  /** When the last clip ends. A track whose sound is missing has none. */
  getTotalTime(tracks: Track[]): number {
    return tracks
      .flatMap((track) => {
        const sound = this.retrieveAudioBuffer(track.trackId);
        if (!sound) return [];
        const { duration = sound.duration } = track;
        return getClips({ ...track, duration });
      })
      .reduce((end, clip) => Math.max(end, getClipEnd(clip)), 0);
  }

  // --- Mixer delegates ---

  retrieveChannel(trackId: string): AudioChannel | undefined {
    return this.mixer.retrieveChannel(trackId);
  }

  // Recreates a mixer channel for a track whose audio source is already
  // stored (e.g. after undo/redo removes and re-adds a track).
  recreateChannel(
    trackId: string,
    pitchSemitones?: number,
    clips?: Clip[],
    isVoice?: boolean,
  ): boolean {
    const source = this.audioSourceRepository.get(trackId);
    if (!source) return false;
    this.createChannel(source, pitchSemitones, clips, isVoice);
    this.resyncSignals(trackId);
    return true;
  }

  private addSource(
    source: AudioSource,
    pitchSemitones?: number,
    clips?: Clip[],
    isVoice?: boolean,
  ): void {
    this.createChannel(source, pitchSemitones, clips, isVoice);
    this.audioSourceRepository.add(source);
  }

  // A shifted track is silent until its render is done. In the wrong key
  // beside the others it would be worse (spec 011, decision 3).
  private createChannel(
    { id, audioBuffer, normalizationGainDb, startTime }: AudioSource,
    pitchSemitones = ORIGINAL_PITCH,
    clips = getClips({ startTime, duration: audioBuffer.duration }),
    isVoice = false,
  ): void {
    this.mixer.createChannel(id, normalizationGainDb);
    const renders = new KeptRenders(id, audioBuffer);
    const pieces = new TrackPieces(
      audioBuffer,
      clips,
      (sound, playedClips) =>
        this.mixer.retrieveChannel(id)?.setSound(sound, playedClips),
      renders,
    );
    const updateSound = () => {
      const { sound } = pitch.state.value;
      if (sound) pieces.setSound(sound);
    };
    const pitch = new TrackPitch(
      audioBuffer,
      { semitones: pitchSemitones, isVoice },
      updateSound,
      renders,
    );
    updateSound();
    this.mixer
      .retrieveChannel(id)
      ?.setCurves(this.curves.get(id) ?? NO_CURVE_POINTS);
    this.pitches.set(id, pitch);
    this.pieces.set(id, pieces);
    this.renders.set(id, renders);
    this.storeVersion.value++;
  }

  // --- Clips ---

  setClips(trackId: TrackId, clips: Clip[]): void {
    this.pieces.get(trackId)?.setClips(clips);
  }

  /** A note of the track at once, through its effects. */
  soundNote(trackId: TrackId, note: NoteSound): void {
    this.mixer.soundNote(trackId, note);
  }

  // --- Fades ---

  setCurves(trackId: TrackId, points: TrackCurvePoints): void {
    this.curves.set(trackId, points);
    this.mixer.retrieveChannel(trackId)?.setCurves(points);
  }

  // --- Pitch ---

  setPitch(trackId: TrackId, semitones: number): void {
    this.pitches.get(trackId)?.set(semitones);
  }

  /** A voice sounds like the same singer at every pitch. */
  setVoice(trackId: TrackId, isVoice: boolean): void {
    this.pitches.get(trackId)?.setVoice(isVoice);
  }

  /** What a track plays, at the pitch and length that were asked for. */
  retrieveSound(trackId: TrackId): ClipSound | undefined {
    return this.pieces.get(trackId)?.state.value.sound ?? undefined;
  }

  /**
   * Resolves when neither these tracks nor a note of them wait for a sound at
   * another pitch or length. One that is removed meanwhile is not waited for.
   */
  whenSoundReady(trackIds: TrackId[]): Promise<void> {
    const isReady = computed(() =>
      trackIds.every(
        (id) =>
          this.signals.pitch(id)?.value.status !== 'rendering' &&
          this.signals.pieces(id)?.value.status !== 'rendering',
      ),
    );
    return new Promise((resolve) => {
      const unsubscribe = isReady.subscribe((ready) => {
        if (!ready) return;
        resolve();
        // Not yet assigned when it is ready at once.
        queueMicrotask(() => unsubscribe());
      });
    });
  }

  // --- Cleanup ---

  deleteChannel(trackId: string): void {
    this.pitches.get(trackId)?.cancel();
    this.pitches.delete(trackId);
    this.pieces.get(trackId)?.cancel();
    this.pieces.delete(trackId);
    this.renders.get(trackId)?.close();
    this.renders.delete(trackId);
    this.mixer.deleteChannel(trackId);
    this.storeVersion.value++;
  }

  // Unloads every track. The service outlives the project page, so a project
  // that is left must take its tracks along: they all play on the one
  // transport, whichever project is open.
  reset(): void {
    this.resetCount++;
    for (const trackId of this.signalStore.keys()) {
      this.disposeSignals(trackId);
    }
    for (const pitch of this.pitches.values()) pitch.cancel();
    this.pitches.clear();
    for (const pieces of this.pieces.values()) pieces.cancel();
    this.pieces.clear();
    // What is still being stored may finish: these tracks are not deleted.
    this.renders.clear();
    this.mixer.deleteAllChannels();
    this.mixer.resetMix();
    this._mixEffects.value = DEFAULT_EFFECT_AMOUNTS;
    this.curves.clear();
    this.audioSourceRepository.clear();
    this.storeVersion.value++;
  }

  // --- Signal-to-channel sync ---

  // Re-binds signal sync after a channel is rebuilt. The undo flow
  // (projectPageEffects' useTrackSideEffects) recreates signals before the
  // channel exists, so createSignals cannot wire the sync there — and a
  // fresh channel starts at dry defaults regardless. Re-running the sync
  // effects pushes every current signal value (volume, mute, solo, effect
  // amounts) into the new channel immediately (the #212 regression class).
  private resyncSignals(trackId: TrackId): void {
    const signals = this.signalStore.get(trackId);
    const channel = this.mixer.retrieveChannel(trackId);
    if (!signals || !channel) return;
    this.disposeSyncEffects(trackId);
    this.setupChannelSync(trackId, signals, channel);
  }

  private disposeSyncEffects(trackId: TrackId): void {
    const disposers = this.effectDisposers.get(trackId);
    if (disposers) {
      for (const dispose of disposers) dispose();
      this.effectDisposers.delete(trackId);
    }
  }

  private setupChannelSync(
    trackId: TrackId,
    signals: TrackSignals,
    channel: AudioChannel,
  ): void {
    const disposers: Array<() => void> = [];

    disposers.push(
      effect(() => {
        channel.volume = signals.volume.value;
      }),
    );

    disposers.push(
      effect(() => {
        const alone = this._aloneTrackId.value;
        const isMix = alone === null;
        channel.mute = isMix ? signals.mute.value : alone !== trackId;
        channel.solo = isMix && signals.solo.value;
      }),
    );

    disposers.push(
      effect(() => {
        const alone = this._aloneTrackId.value;
        const isHeard =
          alone === null
            ? !this._mutedTracks.value.includes(trackId)
            : alone === trackId;
        if (isHeard) channel.wake();
        else channel.rest();
      }),
    );

    for (const effectId of EFFECT_ORDER) {
      disposers.push(
        effect(() => {
          channel.setEffectAmount(effectId, signals.effects[effectId].value);
        }),
      );
    }

    // Rides the same resync as the amounts do, so a recreated channel keeps
    // the track's tempo sync instead of dropping back to the fixed delay
    // (the #212 regression class).
    disposers.push(
      effect(() => {
        channel.setEchoSync(signals.echoSync.value);
      }),
    );

    this.effectDisposers.set(trackId, disposers);
  }
}

class AudioSourceRepository {
  private audioSources: AudioSource[] = [];

  add(source: AudioSource): void {
    this.audioSources.push(source);
  }

  get(id: string): AudioSource | undefined {
    return this.audioSources.find((source) => source.id === id);
  }

  clear(): void {
    this.audioSources = [];
  }
}

export default TrackService;
