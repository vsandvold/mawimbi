// TrackPitch — which sound a track has at the pitch that was asked for.
//
// Shifting takes seconds, so the sound that is there plays on until the new
// one is ready. Only the original and one shifted sound are ever held: three
// minutes of stereo take about 70 MB (spec 011, decision 4).

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { ORIGINAL_PITCH } from './pitch';
import renderPitch from './renderPitch';

/** Quick taps are rendered once. */
export const PITCH_DEBOUNCE_MS = 400;

export type TrackSound = {
  audioBuffer: AudioBuffer;
  /** How far `audioBuffer` is shifted. It can trail what was asked for. */
  semitones: number;
};

export type PitchState = {
  /** `null` until the first render of a track that was loaded shifted. */
  sound: TrackSound | null;
  status: 'ready' | 'rendering' | 'failed';
};

// One render at a time, over all tracks, so that a project with many shifted
// tracks does not need the memory for all of them at once.
let lastRender: Promise<unknown> = Promise.resolve();

class TrackPitch {
  readonly state: ReadonlySignal<PitchState>;

  private readonly _state;
  private readonly original: TrackSound;
  private readonly onSound: (audioBuffer: AudioBuffer) => void;
  private semitones: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  // Counts requests. A render that an older one began is void.
  private requestCount = 0;

  /** `onSound` is called with every sound but the one it starts with. */
  constructor(
    audioBuffer: AudioBuffer,
    semitones: number,
    onSound: (audioBuffer: AudioBuffer) => void,
  ) {
    this.original = { audioBuffer, semitones: ORIGINAL_PITCH };
    this.semitones = semitones;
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
    this.cancel();

    const { sound } = this._state.value;
    if (semitones === ORIGINAL_PITCH) {
      this.finish(this.original, 'ready');
    } else if (sound?.semitones === semitones) {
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

  /** What is still being rendered is dropped, also when the track is gone. */
  cancel(): void {
    clearTimeout(this.timer);
    this.requestCount++;
  }

  private async render(request: number): Promise<void> {
    const { semitones, original } = this;
    const isVoid = () => request !== this.requestCount;
    const rendering = lastRender.then(() =>
      isVoid() ? null : renderPitch(original.audioBuffer, semitones),
    );
    lastRender = rendering.catch(() => {});
    try {
      const audioBuffer = await rendering;
      if (!audioBuffer || isVoid()) return;
      this.finish({ audioBuffer, semitones }, 'ready');
    } catch (error) {
      if (isVoid()) return;
      console.warn('[pitch] Could not shift a track', error);
      this.finish(original, 'failed');
    }
  }

  private finish(sound: TrackSound, status: 'ready' | 'failed'): void {
    const hasChanged = sound !== this._state.value.sound;
    this._state.value = { sound, status };
    if (hasChanged) this.onSound(sound.audioBuffer);
  }
}

export default TrackPitch;
