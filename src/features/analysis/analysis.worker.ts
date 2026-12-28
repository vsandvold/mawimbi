// Polyfill `window` for TF.js — must be first import (before Basic Pitch)
import '../../shared/workerWindowPolyfill';

import { mixToMono } from './CQTAnalyser';
import {
  type MelodyData,
  extractMelody,
  preWarmBasicPitch,
} from '../transcription/MelodyExtractor';
import { type RhythmData, analyseRhythm } from '../rhythm/RhythmAnalyser';
import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import { analysePerceptsWithBreaks, perceptBuffers } from './percepts';

/** What the worker can find out about a track. */
export type AnalysisResults = {
  percepts: PerceptualFeatures;
  melody: MelodyData;
  rhythm: RhythmData;
};

export type AnalysisKind = keyof AnalysisResults;

export type AnalysisRequest = {
  id: number;
  kind: AnalysisKind;
  channelData: Float32Array[];
  sampleRate: number;
  length: number;
};

/** Nobody waits for the answer to `id` any more. There will be one still. */
export type AnalysisCancellation = { id: number; kind: 'cancel' };

export type AnalysisResponse =
  | { id: number; type: 'result'; data: AnalysisResults[AnalysisKind] }
  | { id: number; type: 'error'; message: string };

// TypeScript sees `self` as Window (DOM lib), but in a worker it is
// DedicatedWorkerGlobalScope with a different postMessage signature.
type WorkerSelf = {
  onmessage:
    | ((event: MessageEvent<AnalysisRequest | AnalysisCancellation>) => void)
    | null;
  postMessage(message: AnalysisResponse, transfer?: Transferable[]): void;
};

const workerSelf = self as unknown as WorkerSelf;

const ANALYSERS: {
  [K in AnalysisKind]: (
    request: AnalysisRequest,
  ) => AnalysisResults[K] | Promise<AnalysisResults[K]>;
} = {
  percepts: ({ id, channelData, sampleRate, length }) =>
    analysePerceptsWithBreaks(channelData, sampleRate, length, () =>
      takeBreak(id),
    ),
  melody: ({ channelData, sampleRate, length }) =>
    extractMelody(mixToMono(channelData, length), sampleRate),
  rhythm: ({ channelData, sampleRate, length }) =>
    analyseRhythm(mixToMono(channelData, length), sampleRate),
};

const cancelled = new Set<number>();

/** Lets messages in: a cancellation, or a short preview that goes ahead. */
async function takeBreak(id: number): Promise<void> {
  // Not a timer, which browsers slow down when it is used in a row.
  const { port1, port2 } = new MessageChannel();
  await new Promise((resolve) => {
    port1.onmessage = resolve;
    port2.postMessage(null);
  });
  port1.close();
  if (cancelled.has(id)) throw new Error('No longer needed');
}

// The TF.js model loads after the first percepts, so that it is ready when
// the melody is asked for. Failure is non-fatal.
let isModelPreWarmed = false;

workerSelf.onmessage = async ({ data: request }) => {
  if (request.kind === 'cancel') {
    cancelled.add(request.id);
    return;
  }
  const { id, kind, length, sampleRate } = request;
  const duration = (length / sampleRate).toFixed(2);
  console.log(`[${kind}] Analysing ${duration}s at ${sampleRate} Hz`);
  try {
    const data = await ANALYSERS[kind](request);
    const transfer = 'loudness' in data ? perceptBuffers(data) : [];
    workerSelf.postMessage({ id, type: 'result', data }, transfer);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!cancelled.has(id)) {
      console.error(`[${kind}] Analysis failed: ${message}`);
    }
    workerSelf.postMessage({ id, type: 'error', message });
  }
  cancelled.delete(id);
  if (kind === 'percepts' && !isModelPreWarmed) {
    isModelPreWarmed = true;
    preWarmBasicPitch();
  }
};
