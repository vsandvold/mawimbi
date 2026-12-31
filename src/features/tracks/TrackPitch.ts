// TrackPitch — which sound a track has at the pitch that was asked for.
//
// Shifting takes seconds, so the sound that is there plays on until the new
// one is ready. Only the original and one shifted sound are ever held: three
// minutes of stereo take about 70 MB (spec 011, decision 4).

import { batch, signal, type ReadonlySignal } from '@preact/signals-react';
import type KeptRenders from './KeptRenders';
import { getShiftName, ORIGINAL_PITCH, type PitchShift } from './pitch';
import renderPitch from './renderPitch';
import { renderQueue } from './renderQueue';

/** Quick taps are rendered once. */
export const PITCH_DEBOUNCE_MS = 400;

export type TrackSound = {
  audioBuffer: AudioBuffer;
  /** How far `audioBuffer` is shifted. It can trail what was asked for. */
  semitones: number;
  /** Parts of it with a pitch of their own are shifted as a voice. */
  isVoice: boolean;
};

export type PitchState = {
  /** `null` until the first render of a track that was loaded shifted. */
  sound: TrackSound | null;
  status: 'ready' | 'rendering' | 'failed';
};

class TrackPitch {
  readonly state: ReadonlySignal<PitchState>;

  private readonly _state;
  private original: TrackSound;
  private readonly onSound: (audioBuffer: AudioBuffer) => void;
  private semitones: number;
  private isVoice: boolean;
  private timer: ReturnType<typeof setTimeout> | undefined;
  // Counts requests. A render that an older one began is void.
  private requestCount = 0;

  /** `onSound` is called with every sound but the one it starts with. */
  constructor(
    audioBuffer: AudioBuffer,
    { semitones, isVoice }: PitchShift,
    onSound: (audioBuffer: AudioBuffer) => void,
    private readonly renders?: KeptRenders,
  ) {
    this.original = { audioBuffer, semitones: ORIGINAL_PITCH, isVoice };
    this.semitones = semitones;
    this.isVoice = isVoice;
    this.onSound = onSound;
    const isOriginal = semitones === ORIGINAL_PITCH;
    this._state = signal<PitchState>(
      isOriginal
        ? { sound: this.original, status: 'ready' }
        : { sound: null, status: 'rendering' },
    );
    this.state = this._state;
    if (!isOriginal) void this.render(this.requestCount);
  }

  set(semitones: number): void {
    if (semitones === this.semitones) return;
    this.semitones = semitones;
    this.update();
  }

  /** The instrument is found some time after the track is there. */
  setVoice(isVoice: boolean): void {
    if (isVoice === this.isVoice) return;
    this.isVoice = isVoice;
    this.original = { ...this.original, isVoice };
    this.update();
  }

  /** What is still being rendered is dropped, also when the track is gone. */
  cancel(): void {
    clearTimeout(this.timer);
    this.requestCount++;
  }

  private update(): void {
    this.cancel();
    const { semitones, isVoice } = this;
    const { sound } = this._state.value;
    if (semitones === ORIGINAL_PITCH) {
      this.finish(this.original, 'ready');
    } else if (sound?.semitones === semitones && sound.isVoice === isVoice) {
      this.finish(sound, 'ready');
    } else {
      this._state.value = { sound, status: 'rendering' };
      const request = this.requestCount;
      this.timer = setTimeout(
        () => void this.render(request),
        PITCH_DEBOUNCE_MS,
      );
    }
  }

  private async render(request: number): Promise<void> {
    const { semitones, isVoice, original } = this;
    const shift = { semitones, isVoice };
    const isVoid = () => request !== this.requestCount;
    try {
      const kept = await this.renders?.load('track', getShiftName(shift));
      const audioBuffer =
        kept ??
        (await renderQueue.run(async () =>
          isVoid() ? null : renderPitch(original.audioBuffer, shift),
        ));
      if (!audioBuffer || isVoid()) return;
      this.finish({ audioBuffer, ...shift }, 'ready');
    } catch (error) {
      if (isVoid()) return;
      console.warn('[pitch] Could not shift a track', error);
      this.finish(original, 'failed');
    }
  }

  private finish(sound: TrackSound, status: 'ready' | 'failed'): void {
    const hasChanged = sound !== this._state.value.sound;
    // Notes of the track may have to follow. Whoever waits for its sound must
    // not see it as ready in between.
    batch(() => {
      this._state.value = { sound, status };
      if (hasChanged) this.onSound(sound.audioBuffer);
    });
    const isRendered = sound !== this.original;
    this.renders?.keep(
      'track',
      new Map(isRendered ? [[getShiftName(sound), sound.audioBuffer]] : []),
    );
  }
}

export default TrackPitch;
