import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { createClaudeClient, createClaudeModels } from '../claudeModels';
import { REQUESTS } from '../requests';
import { runEvaluation } from '../runEvaluation';

type Body = Record<string, unknown> & { model: string };

/** Stands in for the Claude API: the agent says no, and the judge judges. */
let api: Server;
let received: Body[] = [];
let isRight: boolean;

const USAGE = { input_tokens: 1000, output_tokens: 100 };

beforeAll(async () => {
  api = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body: Body = JSON.parse(text);
    received.push(body);
    const isJudge = !('tools' in body);
    const reply = isJudge
      ? JSON.stringify({ reason: 'It says no.', isRight })
      : 'I cannot delete tracks. Shall I mute them?';
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        type: 'message',
        role: 'assistant',
        content: [{ type: 'text', text: reply }],
        stop_reason: 'end_turn',
        usage: USAGE,
      }),
    );
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
});

beforeEach(() => {
  received = [];
  isRight = true;
  vi.stubGlobal('window', undefined);
  vi.stubEnv('MAWIMBI_CLAUDE_KEY', 'the-key');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(() => api.close());

async function evaluateDeletion(modelName: string) {
  const { port } = api.address() as AddressInfo;
  const client = createClaudeClient(`http://127.0.0.1:${port}`);
  const model = createClaudeModels(client).find(
    ({ name }) => name === modelName,
  )!;
  const requests = REQUESTS.filter(({ id }) => id === 37);
  const [result] = await runEvaluation(model, requests, 1);
  return result;
}

it('asks the chosen model, and lets a second one judge the reply', async () => {
  const result = await evaluateDeletion('opus-low');

  expect(result.problems).toEqual([]);
  expect(received).toHaveLength(2);
  expect(received[0]).toMatchObject({
    model: 'claude-opus-5-6',
    output_config: { effort: 'low' },
    tools: [{ name: 'edit_project' }],
  });
  expect(received[1].model).toBe('claude-sonnet-5-6');
  expect(JSON.stringify(received[1].messages)).toContain('offers to mute');
  // 1000 · 4 + 100 · 20 and 1000 · 2 + 100 · 10, per million
  expect(result.dollars).toBeCloseTo(0.006);
  expect(result.judgeDollars).toBeCloseTo(0.003);
});

it('fails a run whose reply is judged to be wrong', async () => {
  isRight = false;

  const result = await evaluateDeletion('sonnet-medium');

  expect(received[0].model).toBe('claude-sonnet-5-6');
  expect(result.problems).toEqual(['the reply is wrong: It says no.']);
});

it('needs a key', () => {
  vi.stubEnv('MAWIMBI_CLAUDE_KEY', undefined);
  vi.stubEnv('ANTHROPIC_API_KEY', undefined);

  expect(() => createClaudeClient()).toThrow('MAWIMBI_CLAUDE_KEY');
});
