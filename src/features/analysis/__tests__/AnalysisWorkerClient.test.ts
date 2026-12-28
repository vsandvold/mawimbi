import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  type AnalysisRequest,
  type AnalysisResponse,
} from '../analysis.worker';
import { IDLE_MS } from '../../../shared/IdleTimer';
import AnalysisWorkerClient from '../AnalysisWorkerClient';

class FakeWorker {
  static started: FakeWorker[] = [];
  onmessage!: (event: { data: AnalysisResponse }) => void;
  onerror!: (event: unknown) => void;
  terminate = vi.fn();
  postMessage = vi.fn<(request: AnalysisRequest, t: Transferable[]) => void>();
  constructor() {
    FakeWorker.started.push(this);
  }
  answer(data: AnalysisResponse) {
    this.onmessage({ data });
  }
}

const requestsTo = (worker: FakeWorker) =>
  worker.postMessage.mock.calls.map(([request]) => request);

const melody = { notes: [] } as never;
const samples = new Float32Array(4410);
const audioBuffer = {
  numberOfChannels: 1,
  sampleRate: 44100,
  length: samples.length,
  getChannelData: () => samples,
} as unknown as AudioBuffer;

beforeEach(() => {
  FakeWorker.started = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('answers the other requests while notes are looked for', async () => {
  const client = new AnalysisWorkerClient();
  const first = client.extractMelody(audioBuffer);
  const second = client.extractRhythm(audioBuffer);
  const [worker] = FakeWorker.started;
  const [a, b] = requestsTo(worker);
  expect([a.kind, b.kind]).toEqual(['melody', 'rhythm']);

  const rhythm = { bpm: 120 } as never;
  worker.answer({ id: b.id, type: 'result', data: rhythm });
  worker.answer({ id: a.id, type: 'result', data: melody });
  await expect(first).resolves.toBe(melody);
  await expect(second).resolves.toBe(rhythm);
  expect(FakeWorker.started).toHaveLength(1);
});

it.each(['extractMelody', 'extractRhythm'] as const)(
  'copies a recording for %s only when the worker is free for it',
  async (method) => {
    const client = new AnalysisWorkerClient();
    const copy = vi.spyOn(samples, 'slice');
    const requests = [1, 2, 3].map(() => client[method](audioBuffer));
    const [worker] = FakeWorker.started;
    expect(copy).toHaveBeenCalledTimes(1);

    worker.answer({ id: 0, type: 'result', data: melody });
    await vi.waitFor(() => expect(requestsTo(worker)).toHaveLength(2));
    expect(copy).toHaveBeenCalledTimes(2);

    // A failed one does not stop the rest.
    worker.answer({ id: 1, type: 'error', message: 'too short' });
    await expect(requests[1]).rejects.toThrow('too short');
    await vi.waitFor(() => expect(requestsTo(worker)).toHaveLength(3));
    worker.answer({ id: 2, type: 'result', data: melody });
    await expect(requests[2]).resolves.toBe(melody);
  },
);

it('goes on with a new worker when one crashes with requests waiting', async () => {
  const client = new AnalysisWorkerClient();
  const lost = client.extractRhythm(audioBuffer);
  const waiting = client.extractRhythm(audioBuffer);
  FakeWorker.started[0].onerror({});
  await expect(lost).rejects.toThrow('crashed');

  await vi.waitFor(() => expect(FakeWorker.started).toHaveLength(2));
  FakeWorker.started[1].answer({ id: 1, type: 'result', data: melody });
  await expect(waiting).resolves.toBe(melody);
});

it('transfers a copy, because the player needs the original', () => {
  void new AnalysisWorkerClient().extractMelody(audioBuffer);
  const [request, transfer] = FakeWorker.started[0].postMessage.mock.lastCall!;
  expect(request.channelData[0]).toEqual(samples);
  expect(request.channelData[0].buffer).not.toBe(samples.buffer);
  expect(transfer).toEqual([request.channelData[0].buffer]);
});

it('rejects with the reason of the worker', async () => {
  const request = new AnalysisWorkerClient().extractMelody(audioBuffer);
  const [worker] = FakeWorker.started;
  worker.answer({ id: 0, type: 'error', message: 'no model' });
  await expect(request).rejects.toThrow('no model');
});

it('starts a new worker after a crash', async () => {
  const client = new AnalysisWorkerClient();
  const lost = client.extractMelody(audioBuffer);
  FakeWorker.started[0].onerror({});
  await expect(lost).rejects.toThrow('crashed');
  expect(FakeWorker.started[0].terminate).toHaveBeenCalled();

  const next = client.extractMelody(audioBuffer);
  FakeWorker.started[1].answer({ id: 1, type: 'result', data: melody });
  await expect(next).resolves.toBe(melody);
});

it('makes percepts itself when the worker cannot', async () => {
  const percepts = new AnalysisWorkerClient().analysePercepts(audioBuffer);
  FakeWorker.started[0].onerror({});
  await expect(percepts).resolves.toMatchObject({ count: 4 });
});

it('does without workers where there are none', async () => {
  vi.stubGlobal('Worker', undefined);
  const client = new AnalysisWorkerClient();
  await expect(client.extractMelody(audioBuffer)).rejects.toThrow();
  await expect(client.analysePercepts(audioBuffer)).resolves.toMatchObject({
    count: 4,
  });
});

it('looks for notes and beats only after a recording, but draws', async () => {
  const client = new AnalysisWorkerClient();
  client.hold();
  void client.extractMelody(audioBuffer);
  void client.extractRhythm(audioBuffer);
  const percepts = client.analysePercepts(audioBuffer);
  const [worker] = FakeWorker.started;
  expect(requestsTo(worker).map(({ kind }) => kind)).toEqual(['percepts']);
  worker.answer({ id: 0, type: 'result', data: melody });
  await percepts;

  client.release();
  await vi.waitFor(() => expect(requestsTo(worker)).toHaveLength(3));
});

it('closes a worker that has had nothing to do for a while', async () => {
  vi.useFakeTimers();
  const client = new AnalysisWorkerClient();
  void client.extractMelody(audioBuffer);
  void client.extractRhythm(audioBuffer);
  const [worker] = FakeWorker.started;
  worker.answer({ id: 1, type: 'result', data: melody });
  vi.advanceTimersByTime(IDLE_MS);
  expect(worker.terminate).not.toHaveBeenCalled();

  worker.answer({ id: 0, type: 'result', data: melody });
  vi.advanceTimersByTime(IDLE_MS);
  expect(worker.terminate).toHaveBeenCalledOnce();
  vi.useRealTimers();

  const next = client.extractMelody(audioBuffer);
  await vi.waitFor(() => expect(FakeWorker.started).toHaveLength(2));
  FakeWorker.started[1].answer({ id: 2, type: 'result', data: melody });
  await expect(next).resolves.toBe(melody);
});

it('stops work that nobody waits for, and never starts what waits', async () => {
  const client = new AnalysisWorkerClient();
  const [first, second] = [new AbortController(), new AbortController()];
  const running = client.analysePercepts(audioBuffer, first.signal);
  const waiting = client.analysePercepts(audioBuffer, second.signal);
  const [worker] = FakeWorker.started;
  second.abort();
  first.abort();
  expect(worker.postMessage).toHaveBeenLastCalledWith({
    id: 0,
    kind: 'cancel',
  });
  worker.answer({ id: 0, type: 'error', message: 'No longer needed' });
  // Not the main thread instead.
  await expect(running).rejects.toThrow(/abort/i);
  await expect(waiting).rejects.toThrow(/abort/i);
  expect(console.warn).not.toHaveBeenCalled();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
});

it('lets a few seconds go ahead of a whole track', () => {
  const client = new AnalysisWorkerClient();
  void client.analysePercepts(audioBuffer);
  void client.analyseWindow(audioBuffer);
  expect(requestsTo(FakeWorker.started[0])).toHaveLength(2);
});
