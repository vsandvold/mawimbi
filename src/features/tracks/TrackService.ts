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
import { type EchoSync } from './echoSync';
import { LoudnessNormalizer } from './LoudnessNormalizer';
import MixerService, { type AudioChannel } from './MixerService';
import { ORIGINAL_PITCH } from './pitch';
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
  blobUrl: string;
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
  clips?: Clip[];
};

// Sonic counterpart of edit mode's visual background dim (spec 004):
// non-active tracks drop by this much so the edited track reads as the
// foreground of one mix without silencing its context (edit mode never
// auto-solos). Ear-tuning belongs to the on-device QA pass, like the
// effect-macro curves.
export const EDIT_FOCUS_DIM_DB = -12;

class TrackService {
  private readonly mixer: MixerService;

  // --- Private signals (only the service writes these) ---

  private readonly _mutedTracks: ReadonlySignal<TrackId[]>;

  // --- Narrow channel for reactive consumers (hooks) ---

  readonly signals: {
    readonly mutedTracks: ReadonlySignal<TrackId[]>;
    readonly pitch: (
      trackId: TrackId,
    ) => ReadonlySignal<PitchState> | undefined;
  };

  private context: Context;
  private audioSourceRepository: AudioSourceRepository;
  private signalStore = new Map<TrackId, TrackSignals>();
  private effectDisposers = new Map<TrackId, Array<() => void>>();
  private pitches = new Map<TrackId, TrackPitch>();
  private onTrackCreated: TrackCreatedCallback | null = null;

  // Counts resets. Decoding takes a while, and what was begun before a reset
  // belongs to a project that is no longer open.
  private resetCount = 0;

  // Bumped on every store mutation so computed signals that depend on the
  // store's membership (e.g. mutedTracks) know to re-evaluate.
  private storeVersion = signal(0);

  // Mirrors the workstation's edit mode into the audio engine (see
  // setEditFocus). Private so the channel-sync effects are the only
  // consumers; the workstation drives it through the setter.
  private readonly _editFocusTrackId = signal<TrackId | null>(null);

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
      mutedTracks: this._mutedTracks,
      pitch: (trackId) => {
        // A track that comes back by undo has a new one.
        void this.storeVersion.value;
        return this.pitches.get(trackId)?.state;
      },
    };
  }

  // --- Plain getter for non-reactive consumers (tests, workflows) ---

  get mutedTracks(): TrackId[] {
    return this._mutedTracks.value;
  }

  // --- Edit-mode audio focus ---

  // While a track is focused for editing, muting and solo are bypassed at
  // the channel level and every other track is dimmed by
  // EDIT_FOCUS_DIM_DB, so the edited track is always audible over a
  // quieter mix. The user's mute/solo/volume signals are never touched —
  // clearing the focus (null) restores the mix exactly as it was.
  setEditFocus(trackId: TrackId | null): void {
    this._editFocusTrackId.value = trackId;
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
    const blob = new Blob([arrayBuffer], { type: 'audio/*' });
    const blobUrl = URL.createObjectURL(blob);
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource({
      id: trackId,
      audioBuffer,
      blobUrl,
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
    arrayBuffer: ArrayBuffer,
    startTime: number,
  ): TrackCreationResult {
    const trackId = uuidv4();
    const blob = new Blob([arrayBuffer], { type: 'audio/*' });
    const blobUrl = URL.createObjectURL(blob);
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource({
      id: trackId,
      audioBuffer,
      blobUrl,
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
    const blob = new Blob([arrayBuffer], { type: 'audio/*' });
    const blobUrl = URL.createObjectURL(blob);
    const normalizationGainDb =
      LoudnessNormalizer.calculateNormalizationGain(audioBuffer);
    const initialVolume =
      LoudnessNormalizer.gainToInitialVolume(normalizationGainDb);

    this.addSource(
      {
        id: trackId,
        audioBuffer,
        blobUrl,
        normalizationGainDb,
        initialVolume,
        startTime,
      },
      persisted?.pitchSemitones,
      persisted?.clips,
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

  retrieveBlobUrl(trackId: string): string | undefined {
    return this.audioSourceRepository.get(trackId)?.blobUrl;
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
  ): boolean {
    const source = this.audioSourceRepository.get(trackId);
    if (!source) return false;
    this.createChannel(source, pitchSemitones, clips);
    this.resyncSignals(trackId);
    return true;
  }

  private addSource(
    source: AudioSource,
    pitchSemitones?: number,
    clips?: Clip[],
  ): void {
    this.createChannel(source, pitchSemitones, clips);
    this.audioSourceRepository.add(source);
  }

  // A shifted track is silent until its render is done. In the wrong key
  // beside the others it would be worse (spec 011, decision 3).
  private createChannel(
    { id, audioBuffer, normalizationGainDb, startTime }: AudioSource,
    pitchSemitones = ORIGINAL_PITCH,
    clips = getClips({ startTime, duration: audioBuffer.duration }),
  ): void {
    const isOriginal = pitchSemitones === ORIGINAL_PITCH;
    this.mixer.createChannel(
      id,
      isOriginal ? audioBuffer : null,
      clips,
      normalizationGainDb,
    );
    this.pitches.set(
      id,
      new TrackPitch(audioBuffer, pitchSemitones, (sound) =>
        this.mixer.retrieveChannel(id)?.setSound(sound),
      ),
    );
    this.storeVersion.value++;
  }

  // --- Clips ---

  setClips(trackId: TrackId, clips: Clip[]): void {
    this.mixer.retrieveChannel(trackId)?.setClips(clips);
  }

  // --- Pitch ---

  setPitch(trackId: TrackId, semitones: number): void {
    this.pitches.get(trackId)?.set(semitones);
  }

  /** What a track plays: its original sound, or that at another pitch. */
  retrieveSound(trackId: TrackId): AudioBuffer | undefined {
    return this.pitches.get(trackId)?.state.value.sound?.audioBuffer;
  }

  /**
   * Resolves when none of these tracks waits for a sound at another pitch.
   * One that is removed in the meantime is not waited for.
   */
  whenPitchReady(trackIds: TrackId[]): Promise<void> {
    const isReady = computed(() =>
      trackIds.every(
        (id) => this.signals.pitch(id)?.value.status !== 'rendering',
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
    this.mixer.deleteAllChannels();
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

    // Registered first so the channel has a slider volume before the edit
    // effect below can apply a dim (setDimGainDb is a no-op until then).
    disposers.push(
      effect(() => {
        channel.volume = signals.volume.value;
      }),
    );

    // One effect for dim + mute/solo bypass so their order is fixed: the
    // dim lands (as a snap, while the channel is still muted) before the
    // mute bypass releases — split effects would leave that ordering to
    // the signal library. The bypass acts at the channel level only; the
    // user's signals stay untouched, so exiting edit mode restores them.
    disposers.push(
      effect(() => {
        const editFocus = this._editFocusTrackId.value;
        const isEditFocusActive = editFocus !== null;
        const isDimmed = isEditFocusActive && editFocus !== trackId;
        channel.setDimGainDb(isDimmed ? EDIT_FOCUS_DIM_DB : 0);
        channel.mute = isEditFocusActive ? false : signals.mute.value;
        channel.solo = isEditFocusActive ? false : signals.solo.value;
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
    for (const { blobUrl } of this.audioSources) URL.revokeObjectURL(blobUrl);
    this.audioSources = [];
  }
}

export { AudioChannel } from './MixerService';

export default TrackService;
