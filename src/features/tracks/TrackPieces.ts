// TrackPieces — the sounds of the parts of a track that have a pitch or length
// (spec 013, N5), or Crush or Tone (spec 014, decision 6) of their own.
//
// Each piece is rendered alone. One at another pitch is made from the original,
// so that it is shifted only once however the track is shifted. What is played
// changes when all pieces are ready, so nothing is ever heard half changed. Only
// those in use are kept.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import { type Clip, getClipEnd, isRendered, isReshaped } from './clips';
import { EDGE_FADE_SECONDS, getPieceKey, joinForPlaying } from './clipSegments';
import type KeptRenders from './KeptRenders';
import { getShiftName } from './pitch';
import { type ClipSound } from './playClips';
import renderPartEffects from './renderPartEffects';
import { renderPiece } from './renderPitch';
import { renderQueue } from './renderQueue';
import { type TrackSound } from './TrackPitch';

export type PiecesState = {
  status: 'ready' | 'rendering' | 'failed';
  /** The clips that are played now. They can trail what was asked for. */
  clips: Clip[] | null;
  /** What is played now. `null` as long as the track has no sound at all. */
  sound: ClipSound | null;
  /** Whether some of them are silent, because the track was just loaded. */
  isIncomplete: boolean;
};

class TrackPieces {
  readonly state: ReadonlySignal<PiecesState>;

  private readonly _state = signal<PiecesState>({
    status: 'ready',
    clips: null,
    sound: null,
    isIncomplete: false,
  });
  private sound: TrackSound | null = null;
  /** Of `sound`, by key. */
  private pieces = new Map<string, AudioBuffer>();
  /** What is stored is only of use to a track that was just loaded. */
  private isLoaded = false;
  // Counts requests. A render that an older one began is void.
  private requestCount = 0;

  constructor(
    private readonly original: AudioBuffer,
    private clips: Clip[],
    private readonly onSound: (sound: ClipSound, clips: Clip[]) => void,
    private readonly renders?: KeptRenders,
  ) {
    this.state = this._state;
  }

  /** The whole recording, at the pitch of the track. */
  setSound(sound: TrackSound): void {
    const before = this.sound;
    this.sound = sound;
    const isSameRecording = before?.audioBuffer === sound.audioBuffer;
    // It turned out to be a voice, which only changes parts of it.
    if (isSameRecording && this.getRenderedClips().length === 0) return;
    if (!before || getShiftName(before) !== getShiftName(sound)) {
      this.pieces = new Map();
    }
    void this.update();
  }

  setClips(clips: Clip[]): void {
    this.clips = clips;
    void this.update();
  }

  /** What is still being rendered is dropped. */
  cancel(): void {
    this.requestCount++;
  }

  private async update(): Promise<void> {
    this.cancel();
    const { sound, pieces } = this;
    if (!sound) return;
    const request = this.requestCount;
    const isVoid = () => request !== this.requestCount;
    const missing = this.getRenderedClips().filter(
      (clip) => !pieces.has(getPieceKey(clip)),
    );
    if (missing.length === 0) {
      this.finish('ready');
      this.keepPieces();
      return;
    }

    // Nothing plays yet. In the wrong key beside the others, the changed notes
    // would be worse than missing.
    if (!this._state.value.sound) this.play({ isIncomplete: true });
    this._state.value = { ...this._state.value, status: 'rendering' };
    const failed = new Set<string>();
    for (const clip of missing) {
      const key = getPieceKey(clip);
      if (pieces.has(key)) continue;
      try {
        const kept = this.isLoaded
          ? null
          : await this.renders?.load('part', getKeptName(key, sound));
        const piece =
          kept ??
          (await renderQueue.run(async () =>
            isVoid() ? null : this.render(clip, sound),
          ));
        // Kept also if it came too late: most of an edit is often the same.
        if (piece) pieces.set(key, piece);
        if (isVoid()) return;
      } catch (error) {
        if (isVoid()) return;
        console.warn('[pieces] Could not change a part', error);
        pieces.set(key, this.copy(clip, sound));
        failed.add(key);
      }
    }
    this.finish(failed.size > 0 ? 'failed' : 'ready');
    // The next edit is another try.
    for (const key of failed) pieces.delete(key);
    this.keepPieces();
  }

  private finish(status: 'ready' | 'failed'): void {
    const used = new Set(this.getRenderedClips().map(getPieceKey));
    for (const key of this.pieces.keys()) {
      if (!used.has(key)) this.pieces.delete(key);
    }
    this.play({ isIncomplete: false });
    this._state.value = { ...this._state.value, status };
  }

  private keepPieces(): void {
    this.isLoaded = true;
    const { sound, pieces } = this;
    const kept = [...pieces].map(
      ([key, piece]) => [getKeptName(key, sound!), piece] as const,
    );
    this.renders?.keep('part', new Map(kept));
  }

  private play({ isIncomplete }: { isIncomplete: boolean }): void {
    const { clips } = this;
    const sound = {
      recording: this.sound!.audioBuffer,
      pieces: new Map(this.pieces),
    };
    this._state.value = { ...this._state.value, clips, sound, isIncomplete };
    this.onSound(sound, clips);
  }

  /** As they are played, or their keys would not be those that are asked for. */
  private getRenderedClips(): Clip[] {
    const { sampleRate } = this.original;
    return joinForPlaying(this.clips, sampleRate).filter(isRendered);
  }

  private async render(clip: Clip, sound: TrackSound): Promise<AudioBuffer> {
    const { crush = 0, tone = 0 } = clip;
    const measured = this.measure(clip);
    const length = measured.outputLength + measured.tail;
    if (!isReshaped(clip)) {
      const part = { offset: measured.offset, length };
      return renderPartEffects(sound.audioBuffer, part, { crush, tone });
    }
    const piece = await renderPiece(this.original, {
      ...measured,
      semitones: (clip.semitones ?? 0) + sound.semitones,
      isVoice: sound.isVoice,
    });
    return crush > 0 || tone > 0
      ? renderPartEffects(piece, { offset: 0, length }, { crush, tone })
      : piece;
  }

  /** Without its changes, for want of anything better. */
  private copy(clip: Clip, { audioBuffer }: TrackSound): AudioBuffer {
    const source = isReshaped(clip) ? this.original : audioBuffer;
    const { numberOfChannels, sampleRate } = source;
    const { offset, length, outputLength, tail } = this.measure(clip);
    const piece = new AudioBuffer({
      numberOfChannels,
      length: outputLength + tail,
      sampleRate,
    });
    const end = offset + Math.min(length, outputLength) + tail;
    for (let channel = 0; channel < numberOfChannels; channel++) {
      const samples = source.getChannelData(channel);
      piece.copyToChannel(samples.subarray(offset, end), channel);
    }
    return piece;
  }

  private measure(clip: Clip) {
    const toSamples = (seconds: number) =>
      Math.round(seconds * this.original.sampleRate);
    return {
      offset: toSamples(clip.offset),
      length: toSamples(clip.length),
      outputLength: toSamples(getClipEnd(clip) - clip.start),
      // Rounding can ask for one sample more.
      tail: toSamples(EDGE_FADE_SECONDS) + 1,
    };
  }
}

/** How a part sounds also depends on the pitch of its track. */
function getKeptName(pieceKey: string, sound: TrackSound): string {
  return `${getShiftName(sound)}|${pieceKey}`;
}

export default TrackPieces;
