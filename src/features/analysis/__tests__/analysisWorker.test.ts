import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  type AnalysisRequest,
  type AnalysisResponse,
} from '../analysis.worker';

const extractMelody = vi.hoisted(() => vi.fn());
const analyseRhythm = vi.hoisted(() => vi.fn());
const preWarmBasicPitch = vi.hoisted(() => vi.fn());
vi.mock('../../transcription/MelodyExtractor', () => ({
  extractMelody,
  preWarmBasicPitch,
}));
vi.mock('../../rhythm/RhythmAnalyser', () => ({ analyseRhythm }));

const SAMPLE_RATE = 44100;
const answers: [AnalysisResponse, Transferable[]][] = [];
let ask: (request: Partial<AnalysisRequest>) => Promise<void>;

beforeAll(async () => {
  const scope = {
    onmessage: null as ((event: { data: unknown }) => Promise<void>) | null,
    postMessage: (answer: AnalysisResponse, transfer: Transferable[]) =>
      answers.push([answer, transfer]),
  };
  vi.stubGlobal('self', scope);
  await import('../analysis.worker');
  vi.unstubAllGlobals();
  ask = (request) =>
    scope.onmessage!({
      data: {
        id: 1,
        channelData: [new Float32Array(4410), new Float32Array(4410).fill(1)],
        sampleRate: SAMPLE_RATE,
        length: 4410,
        ...request,
      },
    });
});

beforeEach(() => {
  answers.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

it('hands percepts over instead of cloning them, and warms the model up', async () => {
  await ask({ id: 7, kind: 'percepts' });
  await ask({ id: 8, kind: 'percepts' });
  const [[answer, transfer]] = answers;
  expect(answer).toMatchObject({ id: 7, type: 'result', data: { count: 4 } });
  expect(transfer.length).toBeGreaterThan(0);
  expect(preWarmBasicPitch).toHaveBeenCalledOnce();
});

it.each([
  ['melody', extractMelody, { notes: [] }],
  ['rhythm', analyseRhythm, { bpm: 120 }],
] as const)(
  'answers with the %s of all channels',
  async (kind, analyse, data) => {
    analyse.mockResolvedValue(data);
    await ask({ kind });
    expect(answers[0][0]).toEqual({ id: 1, type: 'result', data });
    const [mono, sampleRate] = analyse.mock.lastCall!;
    expect(mono[0]).toBe(0.5);
    expect(sampleRate).toBe(SAMPLE_RATE);
  },
);

it('answers with the reason when it fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  extractMelody.mockRejectedValue(new Error('no model'));
  await ask({ id: 3, kind: 'melody' });
  expect(answers[0][0]).toEqual({ id: 3, type: 'error', message: 'no model' });
});

it('gives up percepts that nobody waits for', async () => {
  const seconds = 60;
  const length = seconds * SAMPLE_RATE;
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const analysing = ask({
    id: 5,
    kind: 'percepts',
    channelData: [new Float32Array(length)],
    length,
  });
  await ask({ id: 5, kind: 'cancel' as never });
  await analysing;
  expect(answers.map(([answer]) => answer)).toEqual([
    { id: 5, type: 'error', message: 'No longer needed' },
  ]);
  expect(error).not.toHaveBeenCalled();
});
