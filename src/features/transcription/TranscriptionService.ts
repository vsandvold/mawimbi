// Owns the lyrics that were found in each track. Whisper listens in a worker,
// one part of a track after the other, and what it has heard so far can be read
// before the rest is there.

import { signal, type ReadonlySignal } from '@preact/signals-react';
import IdleTimer from '../../shared/IdleTimer';
import JobQueue from '../../shared/JobQueue';
import {
  loadTranscription,
  saveTranscription,
} from '../storage/ProjectStorageService';
import type { TrackId } from '../tracks/types';
import type {
  Heard,
  HearRequest,
  Prepared,
  PrepareRequest,
  SungPart,
  WorkerMessage,
} from './transcription.worker';
import type { Transcription } from './types';

export type TranscriptionState = 'idle' | 'transcribing' | 'done' | 'error';

type TranscriptionEntry = {
  state: TranscriptionState;
  /** While transcribing, as far as it has come. */
  result?: Transcription;
};

type PendingRequest = {
  resolve: (result: Prepared | Heard) => void;
  reject: (error: Error) => void;
};

class TranscriptionService {
  private readonly _transcriptions = signal<
    ReadonlyMap<TrackId, TranscriptionEntry>
  >(new Map());
  private readonly _downloadProgress = signal<number | null>(null);

  readonly signals: {
    readonly transcriptions: ReadonlySignal<
      ReadonlyMap<TrackId, TranscriptionEntry>
    >;
    readonly downloadProgress: ReadonlySignal<number | null>;
  } = {
    transcriptions: this._transcriptions,
    downloadProgress: this._downloadProgress,
  };

  private jobs = new Map<TrackId, AbortController>();
  // One question at a time: the worker gets a copy of the sound, and a
  // recording that starts can hold what waits.
  private queue = new JobQueue();
  private worker: Worker | null = null;
  private idleTimer = new IdleTimer(() => this.closeWorker());
  private nextMessageId = 0;
  private pendingRequests = new Map<number, PendingRequest>();

  get downloadProgress(): number | null {
    return this._downloadProgress.value;
  }

  getTranscription(trackId: TrackId): Transcription | undefined {
    return this._transcriptions.value.get(trackId)?.result;
  }

  getTranscriptionState(trackId: TrackId): TranscriptionState {
    return this._transcriptions.value.get(trackId)?.state ?? 'idle';
  }

  // --- Making way for a recording ---

  hold(): void {
    this.queue.hold();
  }

  release(): void {
    this.queue.release();
  }

  // --- Transcription ---

  /** Never rejects. What came of it is in the state of the track. */
  async transcribe(trackId: TrackId, audioBuffer: AudioBuffer): Promise<void> {
    const state = this.getTranscriptionState(trackId);
    if (state === 'transcribing' || state === 'done') return;

    const job = new AbortController();
    this.jobs.set(trackId, job);
    this.setEntry(trackId, { state: 'transcribing' });
    try {
      const stored = await readStored(trackId);
      const result =
        stored ?? (await this.hearTrack(trackId, audioBuffer, job.signal));
      // Otherwise the row would outlive the track, and nothing deletes it
      // (mawimbi#580).
      if (job.signal.aborted) return;
      this.setEntry(trackId, { state: 'done', result });
      if (!stored) await store(result);
    } catch (error) {
      if (job.signal.aborted) return;
      console.error(`[transcription] Failed for track ${trackId}`, error);
      this.setEntry(trackId, { state: 'error' });
    }
  }

  private async hearTrack(
    trackId: TrackId,
    audioBuffer: AudioBuffer,
    signal: AbortSignal,
  ): Promise<Transcription> {
    const runUnlessAborted = <T>(job: () => Promise<T>) =>
      this.queue.run(async () => {
        signal.throwIfAborted();
        return job();
      });

    console.log(`[transcription] Transcribing track ${trackId}`);
    const { language, parts } = await runUnlessAborted(() =>
      this.prepare(audioBuffer),
    );
    let result: Transcription = { trackId, language, segments: [] };
    for (const part of parts) {
      const { segments } = await runUnlessAborted(() =>
        this.hear(part, language),
      );
      signal.throwIfAborted();
      result = { ...result, segments: [...result.segments, ...segments] };
      this.setEntry(trackId, { state: 'transcribing', result });
    }
    console.log(
      `[transcription] Track ${trackId}: ${result.segments.length} lines`,
    );
    return result;
  }

  // --- Cleanup ---

  /** Also stops what is still going on for it. */
  removeTranscription(trackId: TrackId): void {
    this.jobs.get(trackId)?.abort();
    this.jobs.delete(trackId);
    const entries = new Map(this._transcriptions.value);
    entries.delete(trackId);
    this._transcriptions.value = entries;
  }

  reset(): void {
    for (const job of this.jobs.values()) job.abort();
    this.jobs.clear();
    this._transcriptions.value = new Map();
  }

  private setEntry(trackId: TrackId, entry: TranscriptionEntry): void {
    this._transcriptions.value = new Map(this._transcriptions.value).set(
      trackId,
      entry,
    );
  }

  // --- Worker ---

  private prepare(audioBuffer: AudioBuffer): Promise<Prepared> {
    const channelData = Array.from(
      { length: audioBuffer.numberOfChannels },
      (_, channel) => audioBuffer.getChannelData(channel).slice(),
    );
    const { sampleRate } = audioBuffer;
    return this.ask<Prepared>(
      { type: 'prepare', channelData, sampleRate },
      channelData.map(({ buffer }) => buffer),
    );
  }

  private hear(part: SungPart, language: string): Promise<Heard> {
    const request: HearRequest = { type: 'hear', part, language };
    return this.ask<Heard>(request, [part.samples.buffer]);
  }

  private ask<T extends Prepared | Heard>(
    request: PrepareRequest | HearRequest,
    transfer: Transferable[],
  ): Promise<T> {
    this.idleTimer.stop();
    const worker = this.getWorker();
    const id = this.nextMessageId++;
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, {
        resolve: (result) => resolve(result as T),
        reject,
      });
      worker.postMessage({ id, ...request }, transfer);
    });
  }

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('./transcription.worker.ts', import.meta.url),
        { type: 'module' },
      );
      this.worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) =>
        this.handleMessage(data);
      this.worker.onerror = (event) => {
        console.error('[transcription] Worker crashed', event);
        this.closeWorker();
        const requests = [...this.pendingRequests.values()];
        this.pendingRequests.clear();
        this._downloadProgress.value = null;
        for (const { reject } of requests)
          reject(new Error('Transcription worker failed'));
      };
    }
    return this.worker;
  }

  private handleMessage(message: WorkerMessage): void {
    if (message.type === 'log') {
      console[message.level](message.message);
      return;
    }
    if (message.type === 'download-progress') {
      this._downloadProgress.value = message.progress;
      return;
    }
    // It has answered, so the model is there, or cannot be loaded.
    this._downloadProgress.value = null;
    const pending = this.pendingRequests.get(message.id);
    this.pendingRequests.delete(message.id);
    if (this.pendingRequests.size === 0) this.idleTimer.start();
    if (message.type === 'error') pending?.reject(new Error(message.message));
    else pending?.resolve(message.result);
  }

  /** The next request loads the model again, from the browser's cache. */
  private closeWorker(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

/** Storage can be denied or blocked. Then the track is heard once more. */
async function readStored(trackId: TrackId): Promise<Transcription | null> {
  try {
    return await loadTranscription(trackId);
  } catch (error) {
    console.warn('[transcription] Could not read stored lyrics', error);
    return null;
  }
}

async function store(transcription: Transcription): Promise<void> {
  try {
    await saveTranscription(transcription);
  } catch (error) {
    console.warn('[transcription] Could not store lyrics', error);
  }
}

export default TranscriptionService;
