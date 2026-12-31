import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { IDLE_MS } from '../../../shared/IdleTimer';
import * as storage from '../../storage/ProjectStorageService';
import type { Heard, Prepared, WorkerRequest } from '../transcription.worker';
import TranscriptionService from '../TranscriptionService';
import type { TranscriptionSegment } from '../types';

vi.mock('../../storage/ProjectStorageService', { spy: true });

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  postMessage = vi.fn<(request: WorkerRequest) => void>();
  terminate = vi.fn();
}

let workers: FakeWorker[];
let service: TranscriptionService;

beforeEach(() => {
  workers = [];
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    }),
  );
  vi.stubGlobal('indexedDB', new IDBFactory());
  storage.resetDB();
  service = new TranscriptionService();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

const audioBuffer = {
  numberOfChannels: 2,
  length: 4,
  sampleRate: 44_100,
  getChannelData: () => new Float32Array(4),
} as unknown as AudioBuffer;

const line = (text: string, start: number): TranscriptionSegment => ({
  text,
  start,
  end: start + 1,
  words: [{ text, start, end: start + 1 }],
});

const twoParts: Prepared = {
  language: 'no',
  parts: [0, 30].map((start) => ({ start, samples: new Float32Array(8) })),
};

/** The request with this number, over all workers. */
async function awaitRequest(count: number) {
  const getAll = () =>
    workers.flatMap((worker) =>
      worker.postMessage.mock.calls.map(([request]) => ({ worker, request })),
    );
  await vi.waitFor(() => expect(getAll()).toHaveLength(count));
  return getAll()[count - 1];
}

async function answer(count: number, result: Prepared | Heard) {
  const { worker, request } = await awaitRequest(count);
  worker.onmessage!({ data: { type: 'result', id: request.id, result } });
}

async function fail(count: number, message = 'No network') {
  const { worker, request } = await awaitRequest(count);
  worker.onmessage!({ data: { type: 'error', id: request.id, message } });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it('hears one part after the other, and has the lyrics so far', async () => {
  const done = service.transcribe('a', audioBuffer);
  expect(service.getTranscriptionState('a')).toBe('transcribing');
  await answer(1, twoParts);
  const { request } = await awaitRequest(2);
  expect(request).toMatchObject({ type: 'hear', language: 'no' });

  await answer(2, { segments: [line('one', 1)] });
  await awaitRequest(3);
  expect(service.getTranscriptionState('a')).toBe('transcribing');
  expect(service.getTranscription('a')?.segments).toEqual([line('one', 1)]);
  expect(await storage.loadTranscription('a')).toBeNull();

  await answer(3, { segments: [line('two', 31)] });
  await done;
  expect(service.getTranscriptionState('a')).toBe('done');
  const all = { language: 'no', segments: [line('one', 1), line('two', 31)] };
  expect(service.getTranscription('a')).toMatchObject(all);
  expect(await storage.loadTranscription('a')).toMatchObject(all);
});

it('has no lyrics where nobody sings', async () => {
  const done = service.transcribe('a', audioBuffer);
  await answer(1, { language: '', parts: [] });
  await done;
  expect(service.getTranscriptionState('a')).toBe('done');
  expect(service.getTranscription('a')?.segments).toEqual([]);
});

it('does not listen again when the lyrics are stored', async () => {
  const stored = { trackId: 'a', language: 'en', segments: [line('one', 1)] };
  await storage.saveTranscription(stored);
  await service.transcribe('a', audioBuffer);
  expect(service.getTranscription('a')).toMatchObject(stored);
  expect(workers).toEqual([]);
});

it('listens when the storage cannot be read, and shows what it cannot store', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(storage.loadTranscription).mockRejectedValueOnce(new Error('No'));
  vi.mocked(storage.saveTranscription).mockRejectedValueOnce(new Error('No'));
  const done = service.transcribe('a', audioBuffer);
  await answer(1, { language: '', parts: [] });
  await done;
  expect(service.getTranscriptionState('a')).toBe('done');
});

it('listens once, however often it is asked', async () => {
  const done = service.transcribe('a', audioBuffer);
  await service.transcribe('a', audioBuffer);
  await answer(1, { language: '', parts: [] });
  await done;
  await service.transcribe('a', audioBuffer);
  await settle();
  await awaitRequest(1);
});

it('asks one question at a time, and none while it is held', async () => {
  void service.transcribe('a', audioBuffer);
  void service.transcribe('b', audioBuffer);
  await awaitRequest(1);
  await settle();
  await awaitRequest(1);

  service.hold();
  await answer(1, twoParts);
  await settle();
  await awaitRequest(1);
  service.release();
  await awaitRequest(2);
});

it('says that it failed, and tries again when asked', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const failed = service.transcribe('a', audioBuffer);
  await fail(1);
  await failed;
  expect(service.getTranscriptionState('a')).toBe('error');

  const crashed = service.transcribe('a', audioBuffer);
  const { worker } = await awaitRequest(2);
  worker.onerror!({});
  await crashed;
  expect(service.getTranscriptionState('a')).toBe('error');

  const done = service.transcribe('a', audioBuffer);
  await answer(3, { language: '', parts: [] });
  await done;
  expect(service.getTranscriptionState('a')).toBe('done');
  expect(workers).toHaveLength(2);
});

it('stops for a removed track, and stores nothing (mawimbi#580)', async () => {
  const done = service.transcribe('a', audioBuffer);
  await answer(1, twoParts);
  await awaitRequest(2);
  service.removeTranscription('a');
  await answer(2, { segments: [line('one', 1)] });
  await done;
  await settle();
  await awaitRequest(2);
  expect(service.getTranscriptionState('a')).toBe('idle');
  expect(await storage.loadTranscription('a')).toBeNull();
});

it('stops when the project closes, and begins anew when it opens', async () => {
  const closed = service.transcribe('a', audioBuffer);
  await awaitRequest(1);
  service.reset();
  const opened = service.transcribe('a', audioBuffer);
  await answer(1, twoParts);
  await closed;
  await answer(2, { language: 'en', parts: [] });
  await opened;
  expect(service.getTranscription('a')?.language).toBe('en');
});

it('shows how far the download is', async () => {
  const done = service.transcribe('a', audioBuffer);
  const { worker } = await awaitRequest(1);
  worker.onmessage!({ data: { type: 'download-progress', progress: 42 } });
  expect(service.downloadProgress).toBe(42);
  await answer(1, { language: '', parts: [] });
  await done;
  expect(service.downloadProgress).toBeNull();
});

it('unloads the model when nothing follows', async () => {
  const done = service.transcribe('a', audioBuffer);
  const { worker } = await awaitRequest(1);
  vi.useFakeTimers();
  await answer(1, { language: '', parts: [] });
  vi.advanceTimersByTime(IDLE_MS);
  expect(worker.terminate).toHaveBeenCalled();
  vi.useRealTimers();
  await done;
});
