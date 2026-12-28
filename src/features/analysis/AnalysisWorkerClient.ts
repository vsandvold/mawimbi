import { type MelodyData } from '../transcription/MelodyExtractor';
import { type RhythmData } from '../rhythm/RhythmAnalyser';
import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import {
  type AnalysisKind,
  type AnalysisResponse,
  type AnalysisResults,
} from './analysis.worker';
import IdleTimer from '../../shared/IdleTimer';
import JobQueue from '../../shared/JobQueue';
import { analysePercepts } from './percepts';

type PendingRequest = {
  // Each request is only ever answered with the result it asked for.
  resolve: (data: never) => void;
  reject: (error: Error) => void;
};

/**
 * Sends audio to the analysis worker, and hands out its answers. The worker
 * gets a copy of the recording, about 85 MB for four minutes, so a request
 * waits here until the one before it is answered.
 */
class AnalysisWorkerClient {
  private worker: Worker | null = null;
  private nextId = 0;
  private pending = new Map<number, PendingRequest>();
  // Finding notes takes longest, and the worker can answer others meanwhile.
  private melodyQueue = new JobQueue();
  private queue = new JobQueue();
  private windowQueue = new JobQueue();
  private idleTimer = new IdleTimer(() => this.closeWorker());

  /**
   * Leaves the processor to a recording. Only percepts go on, because without
   * them a track has no picture, and they take a second or two.
   */
  hold(): void {
    this.melodyQueue.hold();
    this.queue.hold();
  }

  release(): void {
    this.melodyQueue.release();
    this.queue.release();
  }

  /**
   * Rejects when `signal` is aborted, and the work on it stops. Falls back to
   * the main thread: without percepts there is no picture.
   */
  analysePercepts(
    audioBuffer: AudioBuffer,
    signal?: AbortSignal,
  ): Promise<PerceptualFeatures> {
    return this.queue.runWhileHeld(() =>
      this.requestPercepts(audioBuffer, signal),
    );
  }

  /** For a few seconds of sound. Does not wait for a whole track. */
  analyseWindow(audioBuffer: AudioBuffer): Promise<PerceptualFeatures> {
    return this.windowQueue.run(() => this.requestPercepts(audioBuffer));
  }

  extractMelody(audioBuffer: AudioBuffer): Promise<MelodyData> {
    return this.melodyQueue.run(() => this.request('melody', audioBuffer));
  }

  extractRhythm(audioBuffer: AudioBuffer): Promise<RhythmData> {
    return this.queue.run(() => this.request('rhythm', audioBuffer));
  }

  private async requestPercepts(
    audioBuffer: AudioBuffer,
    signal?: AbortSignal,
  ): Promise<PerceptualFeatures> {
    signal?.throwIfAborted();
    try {
      return await this.request('percepts', audioBuffer, signal);
    } catch (error) {
      signal?.throwIfAborted();
      console.warn('[percepts] Worker failed, using the main thread:', error);
      const { sampleRate, length } = audioBuffer;
      return analysePercepts(readChannels(audioBuffer), sampleRate, length);
    }
  }

  // Async, so that a browser that refuses to start the worker rejects, too.
  private async request<K extends AnalysisKind>(
    kind: K,
    audioBuffer: AudioBuffer,
    signal?: AbortSignal,
  ): Promise<AnalysisResults[K]> {
    this.idleTimer.stop();
    const worker = (this.worker ??= this.startWorker());
    const id = this.nextId++;
    // Copies, because the player still needs the originals.
    const channelData = readChannels(audioBuffer).map((data) => data.slice());
    const { sampleRate, length } = audioBuffer;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(
        { id, kind, channelData, sampleRate, length },
        channelData.map((channel) => channel.buffer),
      );
      // The worker answers that, too, so the queue goes on when it is free.
      const cancel = () => worker.postMessage({ id, kind: 'cancel' });
      signal?.addEventListener('abort', cancel, { once: true });
    });
  }

  private startWorker(): Worker {
    const worker = new Worker(
      new URL('./analysis.worker.ts', import.meta.url),
      {
        type: 'module',
      },
    );
    worker.onmessage = ({ data }: MessageEvent<AnalysisResponse>) => {
      const request = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (this.pending.size === 0) this.idleTimer.start();
      if (data.type === 'error') request?.reject(new Error(data.message));
      else request?.resolve(data.data as never);
    };
    worker.onerror = (event) => {
      console.error('[analysis] Worker crashed:', event);
      // The next request starts another one.
      this.closeWorker();
      for (const { reject } of this.pending.values()) {
        reject(new Error('The analysis worker crashed'));
      }
      this.pending.clear();
    };
    return worker;
  }

  private closeWorker(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

function readChannels(audioBuffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: audioBuffer.numberOfChannels }, (_, channel) =>
    audioBuffer.getChannelData(channel),
  );
}

export default AnalysisWorkerClient;
