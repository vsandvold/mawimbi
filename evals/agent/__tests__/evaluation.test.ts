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
import { REQUESTS, type TestRequest } from '../requests';
import { runEvaluation, type EvaluatedModel } from '../runEvaluation';
import { IDLE_MODEL, RIGHT_MODEL } from '../scriptedModels';

const isOneOf = (id: TestRequest['id'], ...ids: TestRequest['id'][]) =>
  ids.includes(id);

describe('the test requests', () => {
  it('are the 83 of the specs, 27 of them held out', () => {
    // A1 took the place of 38.
    const first = Array.from({ length: 40 }, (_, i) => i + 1);
    const added = Array.from({ length: 26 }, (_, i) => `A${i + 1}`);
    expect(REQUESTS.map(({ id }) => id)).toEqual([
      ...first.filter((id) => id !== 38),
      ...added,
      ...Array.from({ length: 17 }, (_, i) => `E${i + 1}`),
      'F1',
    ]);
    const heldOut = REQUESTS.filter(({ isHeldOut }) => isHeldOut);
    expect(heldOut.map(({ id }) => id)).toEqual([
      ...[3, 6, 9, 15, 18, 21, 25, 30, 34, 36, 39, 40],
      ...['A3', 'A6', 'A9', 'A12', 'A15', 'A17', 'A21', 'A23', 'A25'],
      ...['E3', 'E5', 'E8', 'E11', 'E14', 'E16'],
    ]);
  });
});

/** All requests, each with a whole band to look through. */
const ALL_REQUESTS_MS = 30_000;

describe('the evaluation', { timeout: ALL_REQUESTS_MS }, () => {
  it('passes every run of a model that is always right', async () => {
    const results = await runEvaluation(RIGHT_MODEL, REQUESTS, 2);

    expect(results).toHaveLength(166);
    expect(results.flatMap(({ problems }) => problems)).toEqual([]);
    expect(getPassRate(results)).toBe(1);
    expect(formatReport('right', results)).toContain(
      '- All: 100 % (166 of 166',
    );
  });

  it('passes a model that does nothing only where nothing should change', async () => {
    const results = await runEvaluation(IDLE_MODEL, REQUESTS, 1);

    const passed = results.filter(({ problems }) => problems.length === 0);
    // 35, 36 and E15 expect no change either, but an answer.
    expect(passed.map(({ request }) => request.id)).toEqual([
      ...[11, 27, 32, 34, 37, 'A14', 'A15', 'A24'],
      ...['E6', 'E15', 'E16'],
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
      ...[11, 27, 32, 34, 35, 36, 37, 'A14', 'A15', 'A24'],
      ...['E6', 'E15', 'E16'],
    ]);
  });

  it('counts changes where nothing should change', async () => {
    const model: EvaluatedModel = {
      ...RIGHT_MODEL,
      createTransport: (request) =>
        RIGHT_MODEL.createTransport({ ...request, id: 13 }),
    };
    const requests = REQUESTS.filter(({ id }) => isOneOf(id, 13, 32, 37));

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
    const requests = REQUESTS.filter(({ id }) => isOneOf(id, 11, 13, 27, 32));

    const results = await runEvaluation(model, requests, 1, {
      parallelRuns: 1,
      maxDollars: 2,
    });

    expect(results.map(({ request }) => request.id)).toEqual([11, 13, 27]);
  });

  it('keeps the order when runs are parallel', async () => {
    const requests = REQUESTS.slice(0, 10);
    const results = await runEvaluation(RIGHT_MODEL, requests, 2, {
      parallelRuns: 4,
    });

    expect(getPassRate(results)).toBe(1);
    expect(results.map(({ request }) => request.id)).toEqual(
      requests.flatMap(({ id }) => [id, id]),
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
    expect(results).toHaveLength(83);
    expect(results[10].problems).toEqual(['ended as notSent: Error: offline']);
  });
});

describe('judgeProject', () => {
  const judge = (expected: Expected, ...commands: EditCommand[]) => {
    const { history: project } = openProject('Band');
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

describe('arrangement checks', () => {
  const find = (id: string) => REQUESTS.filter((r) => r.id === id);
  const answer = async (id: string, change: (edit: Edit) => object) => {
    const model = changeEdits((edits) =>
      edits.map((edit) => ({ ...(edit as Edit), ...change(edit as Edit) })),
    );
    const [{ problems }] = await runEvaluation(model, find(id), 1);
    return problems;
  };
  type Edit = Record<string, unknown>;
  const seconds = (from: number, to: number) => ({ type: 'seconds', from, to });

  it.each<[string, string, object]>([
    ['A1', 'too much is cut', { what: seconds(0, 12) }],
    ['A1', 'only one track is cut', { track: 't1' }],
    ['A4', 'it is repeated twice', { times: 2 }],
    ['A7', 'the wrong track is cut', { track: 't1' }],
    ['A8', 'the rest is gone instead', { what: seconds(16, 180) }],
    ['A10', 'the fade is too long', { what: seconds(170, 180) }],
    ['A11', 'the fade is too short', { what: seconds(0, 0.6) }],
    ['A12', 'it is earlier', { to: { type: 'second', value: 0 } }],
    [
      'A12',
      'it is later than asked',
      { to: { type: 'beats_later', value: 2 } },
    ],
    ['A13', 'it ends early', { until_second: 120 }],
    ['A16', 'it is copied', { copy: true }],
    ['A18', 'it goes to the beginning', { to: { type: 'second', value: 0 } }],
    ['A19', 'another note is gone', { what: { type: 'notes', numbers: [4] } }],
    ['A20', 'it is louder', { decibels: 4 }],
    ['A20', 'it is another phrase', { what: { type: 'phrase', number: 3 } }],
    ['A21', 'it is a bar later', { to: { type: 'beats_later', value: 4 } }],
    ['A22', 'it is a semitone', { semitones: 1 }],
    ['A23', 'it is shorter', { factor: 0.7 }],
    ['E7', 'all of the phrase has it', { what: { type: 'phrase', number: 4 } }],
    ['E9', 'it is another effect', { effect: 'tone' }],
    ['E10', 'only one track has it', { track: 't1' }],
    ['E10', 'it goes on for too long', { what: seconds(32, 60) }],
    ['E11', 'all tracks have it', { track: 'song' }],
    ['E12', 'it is hardly heard', { amount: 2 }],
    ['E13', 'some of it is left', { amount: 10 }],
    ['A25', 'another edit is lost', { what: { type: 'phrase', number: 1 } }],
  ])('fails %s if %s', async (id, _name, change) => {
    expect(await answer(id, () => ({}))).toEqual([]);
    expect(await answer(id, () => change)).not.toEqual([]);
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
