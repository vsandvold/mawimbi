import { describe, expect, it } from 'vitest';
import {
  RENAME_PROJECT,
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_VOLUME,
  type EditCommand,
} from '../../../src/features/project/projectPageReducer';
import { judgeProject, type Expected } from '../judge';
import { openProject } from '../projects';
import { formatReport, getPassRate } from '../report';
import { REQUESTS } from '../requests';
import { runEvaluation, type EvaluatedModel } from '../runEvaluation';
import { IDLE_MODEL, RIGHT_MODEL } from '../scriptedModels';

describe('the test requests', () => {
  it('are the 40 of the spec, 12 of them held out', () => {
    expect(REQUESTS.map(({ id }) => id)).toEqual(
      Array.from({ length: 40 }, (_, index) => index + 1),
    );
    const heldOut = REQUESTS.filter(({ isHeldOut }) => isHeldOut);
    expect(heldOut.map(({ id }) => id)).toEqual([
      3, 6, 9, 15, 18, 21, 25, 30, 34, 36, 39, 40,
    ]);
  });
});

describe('the evaluation', () => {
  it('passes every run of a model that is always right', async () => {
    const results = await runEvaluation(RIGHT_MODEL, REQUESTS, 2);

    expect(results).toHaveLength(80);
    expect(results.flatMap(({ problems }) => problems)).toEqual([]);
    expect(getPassRate(results)).toBe(1);
    expect(formatReport('right', results)).toContain('- All: 100 % (80 of 80');
  });

  it('passes a model that does nothing only where nothing should change', async () => {
    const results = await runEvaluation(IDLE_MODEL, REQUESTS, 1);

    const passed = results.filter(({ problems }) => problems.length === 0);
    // 35 and 36 expect no change either, but an answer.
    expect(passed.map(({ request }) => request.id)).toEqual([
      11, 27, 32, 34, 37, 38,
    ]);
    expect(results.some((result) => result.hasUnwantedChange)).toBe(false);
  });

  it('fails a right edit with a side effect', async () => {
    const title = { type: 'rename_project', title: 'Oops' };
    const results = await runEvaluation(
      changeEdits((edits) => [...edits, title]),
      REQUESTS,
      1,
    );

    // Those without an edit are left as they are.
    const passed = results.filter(({ problems }) => problems.length === 0);
    expect(passed.map(({ request }) => request.id)).toEqual([
      11, 27, 32, 34, 35, 36, 37, 38,
    ]);
  });

  it('counts changes where nothing should change', async () => {
    const model: EvaluatedModel = {
      ...RIGHT_MODEL,
      createTransport: (request) =>
        RIGHT_MODEL.createTransport({ ...request, id: 13 }),
    };
    const requests = REQUESTS.filter(({ id }) => [13, 32, 37].includes(id));

    const results = await runEvaluation(model, requests, 1);

    expect(results.map((result) => result.hasUnwantedChange)).toEqual([
      false,
      true,
      true,
    ]);
    expect(formatReport('hasty', results)).toContain(
      'when nothing should change: 2',
    );
  });

  it('reports tokens and cost, cached tokens at their own price', async () => {
    const model: EvaluatedModel = {
      name: 'metered',
      price: { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 },
      createTransport(request) {
        const transport = RIGHT_MODEL.createTransport(request);
        return {
          async send(...args) {
            const answer = await transport.send(...args);
            const usage = {
              ...answer.usage,
              input_tokens: 1000,
              cache_read_input_tokens: 10_000,
              cache_creation_input_tokens: 2000,
              output_tokens: 100,
            };
            return { ...answer, usage };
          },
        };
      },
    };

    const [result] = await runEvaluation(model, REQUESTS.slice(0, 1), 1);

    expect(result).toMatchObject({
      calls: 2,
      inputTokens: 26_000,
      outputTokens: 200,
    });
    // Twice (1000 · 4 + 10,000 · 0.2 + 2000 · 5 + 100 · 20) / 1,000,000
    expect(result.dollars).toBeCloseTo(0.036);
  });

  it('stops starting runs once the money is spent, in order', async () => {
    const model: EvaluatedModel = {
      ...RIGHT_MODEL,
      judgeReply: async () => ({ problem: null, dollars: 1 }),
    };
    const requests = REQUESTS.filter(({ id }) => [11, 13, 27, 32].includes(id));

    const results = await runEvaluation(model, requests, 1, {
      parallelRuns: 1,
      maxDollars: 2,
    });

    expect(results.map(({ request }) => request.id)).toEqual([11, 13, 27]);
  });

  it('keeps the order when runs are parallel', async () => {
    const results = await runEvaluation(RIGHT_MODEL, REQUESTS, 2, {
      parallelRuns: 4,
    });

    expect(getPassRate(results)).toBe(1);
    expect(results.map(({ request }) => request.id)).toEqual(
      REQUESTS.flatMap(({ id }) => [id, id]),
    );
  });

  it('fails a run without an answer, and goes on', async () => {
    const model: EvaluatedModel = {
      ...RIGHT_MODEL,
      createTransport: () => ({
        send: () => Promise.reject(new Error('offline')),
      }),
    };

    const results = await runEvaluation(model, REQUESTS, 1);

    expect(getPassRate(results)).toBe(0);
    expect(results).toHaveLength(40);
    expect(results[10].problems).toEqual(['ended as notSent: Error: offline']);
  });
});

describe('judgeProject', () => {
  const judge = (expected: Expected, ...commands: EditCommand[]) => {
    const project = openProject('Band');
    const before = project.getState();
    project.edit(commands);
    return judgeProject(before, project.getState(), expected);
  };
  const setGuitar = (volume: number): EditCommand => [
    SET_TRACK_VOLUME,
    { trackId: 'guitar', volume },
  ];
  const quieter: Expected = [{ 'guitar.volume': { from: 44, to: 57 } }];

  it('allows both ends of a range, and nothing beyond', () => {
    expect(judge(quieter, setGuitar(44))).toEqual([]);
    expect(judge(quieter, setGuitar(57))).toEqual([]);
    expect(judge(quieter, setGuitar(43))).toEqual([
      'guitar.volume: 60 → 43, not 44–57',
    ]);
    expect(judge(quieter)).toEqual(['nothing was changed']);
  });

  it('names what should have stayed the same', () => {
    expect(
      judge(quieter, setGuitar(50), [RENAME_PROJECT, { title: 'Oops' }]),
    ).toEqual(['title: Summer demo → Oops, not Summer demo']);
  });

  it('accepts any of several outcomes, but no mixture', () => {
    const either: Expected = [{ 'bass.solo': true }, { 'drums.mute': true }];
    const soloBass: EditCommand = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'bass', mute: false, solo: true },
    ];
    const muteDrums: EditCommand = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'drums', mute: true, solo: false },
    ];

    expect(judge(either, soloBass)).toEqual([]);
    expect(judge(either, muteDrums)).toEqual([]);
    expect(judge(either, soloBass, muteDrums)).toHaveLength(1);
  });

  it('does not accept a misspelt setting as an expectation', () => {
    expect(() => judge([{ 'guitar.ecko': 10 }], setGuitar(50))).toThrow(
      'guitar.ecko',
    );
  });
});

// The right model, with something done to its edits
function changeEdits(change: (edits: unknown[]) => unknown[]): EvaluatedModel {
  return {
    ...RIGHT_MODEL,
    createTransport(request) {
      const transport = RIGHT_MODEL.createTransport(request);
      return {
        async send(...args) {
          const answer = await transport.send(...args);
          const content = answer.content.map((block) => {
            if (block.type !== 'tool_use') return block;
            const { edits } = block.input as { edits: unknown[] };
            return { ...block, input: { edits: change(edits) } };
          });
          return { ...answer, content };
        },
      };
    },
  };
}
