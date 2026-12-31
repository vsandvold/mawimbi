// Finds the lyrics of a recording with Whisper, off the main thread. It first
// takes the whole recording and gives back the parts where somebody sings.
// These come back one by one, so that a recording that starts meanwhile has to
// wait for one part at most.

import { resample } from '../classification/resample';
import { findSungParts, type Span } from './findSungParts';
import type { TranscriptionSegment } from './types';
import {
  loadWhisper,
  WHISPER_SAMPLE_RATE,
  type DownloadProgress,
  type Whisper,
} from './whisper';

/** The longest parts, because an intro says little about the language. */
const PARTS_FOR_LANGUAGE = 3;

/** `samples` as Whisper needs them, `start` in seconds of the recording. */
export type SungPart = { start: number; samples: Float32Array };

export type PrepareRequest = {
  type: 'prepare';
  channelData: Float32Array[];
  sampleRate: number;
};
export type Prepared = { language: string; parts: SungPart[] };

export type HearRequest = { type: 'hear'; part: SungPart; language: string };
export type Heard = { segments: TranscriptionSegment[] };

export type WorkerRequest = { id: number } & (PrepareRequest | HearRequest);
export type WorkerMessage =
  | { type: 'result'; id: number; result: Prepared | Heard }
  | { type: 'error'; id: number; message: string }
  | { type: 'download-progress'; progress: number }
  | {
      type: 'log';
      level: 'log' | 'warn' | 'error' | 'debug';
      message: string;
    };

type WorkerSelf = {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
};
const workerSelf = self as unknown as WorkerSelf;

workerSelf.onmessage = async ({ data: request }) => {
  const { id } = request;
  try {
    if (request.type === 'prepare') {
      const result = await prepare(request);
      const buffers = result.parts.map(({ samples }) => samples.buffer);
      workerSelf.postMessage({ type: 'result', id, result }, buffers);
    } else {
      const result = await hear(request);
      workerSelf.postMessage({ type: 'result', id, result });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    workerSelf.postMessage({ type: 'error', id, message });
  }
};

async function prepare(request: PrepareRequest): Promise<Prepared> {
  const { channelData, sampleRate } = request;
  const mono = toMono(channelData);
  const samples = resample(mono, sampleRate, WHISPER_SAMPLE_RATE);
  const spans = findSungParts(samples, WHISPER_SAMPLE_RATE);
  const parts = spans.map(({ start, end }) => ({
    start,
    samples: samples.slice(
      Math.round(start * WHISPER_SAMPLE_RATE),
      Math.round(end * WHISPER_SAMPLE_RATE),
    ),
  }));
  const language = parts.length > 0 ? await findLanguage(parts) : '';
  log(`${parts.length} parts, language "${language}"`);
  return { language, parts };
}

async function hear({ part, language }: HearRequest): Promise<Heard> {
  const whisper = await getWhisper();
  const lines = await whisper.hearLines(part.samples, language);
  const move = <T extends Span>(span: T): T => ({
    ...span,
    start: span.start + part.start,
    end: span.end + part.start,
  });
  const segments = lines.map((line) => ({
    ...move(line),
    words: line.words.map(move),
  }));
  return { segments };
}

async function findLanguage(parts: readonly SungPart[]): Promise<string> {
  const whisper = await getWhisper();
  const longest = [...parts]
    .sort((a, b) => b.samples.length - a.samples.length)
    .slice(0, PARTS_FOR_LANGUAGE);
  const totals = new Map<string, number>();
  for (const { samples } of longest) {
    for (const [language, chance] of await whisper.hearLanguage(samples))
      totals.set(language, (totals.get(language) ?? 0) + chance);
  }
  return [...totals].reduce((best, next) =>
    next[1] > best[1] ? next : best,
  )[0];
}

let whisperPromise: Promise<Whisper> | null = null;

function getWhisper(): Promise<Whisper> {
  whisperPromise ??= loadWhisper(createProgressReport()).catch((error) => {
    // So that the next request tries again.
    whisperPromise = null;
    throw error;
  });
  return whisperPromise;
}

/** Of all files together. */
function createProgressReport(): (progress: DownloadProgress) => void {
  const files = new Map<string, { loaded: number; total: number }>();
  return ({ status, file, loaded, total }) => {
    if (status !== 'progress' || !file || !loaded || !total) return;
    files.set(file, { loaded, total });
    const all = [...files.values()];
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    const share = sum(all.map((f) => f.loaded)) / sum(all.map((f) => f.total));
    workerSelf.postMessage({
      type: 'download-progress',
      progress: Math.round(share * 100),
    });
  };
}

function toMono(channelData: readonly Float32Array[]): Float32Array {
  const mono = new Float32Array(channelData[0].length);
  for (const channel of channelData)
    for (let i = 0; i < mono.length; i++)
      mono[i] += channel[i] / channelData.length;
  return mono;
}

function log(message: string): void {
  workerSelf.postMessage({
    type: 'log',
    level: 'log',
    message: `[transcription] ${message}`,
  });
}
