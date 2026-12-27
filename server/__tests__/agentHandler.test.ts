import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { handleAgentRequest } from '../agentHandler';

const SECRET_TEXT = 'my unreleased song';
const MESSAGES = [{ role: 'user', content: SECRET_TEXT }];

type Received = { headers: IncomingHttpHeaders; body: Record<string, unknown> };

/** Stands in for the Claude API. */
let api: Server;
let baseURL: string;
let received: Received[] = [];
let reply: { status: number; body: object };

const answerWith = (body: object, status = 200) => {
  reply = { status, body };
};

beforeAll(async () => {
  api = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    received.push({ headers: request.headers, body: JSON.parse(body) });
    response.writeHead(reply.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

afterEach(() => vi.unstubAllGlobals());
afterAll(() => api.close());

const logged: string[] = [];

beforeEach(() => {
  received = [];
  logged.length = 0;
  // The SDK refuses to run in a browser, which is what jsdom looks like.
  vi.stubGlobal('window', undefined);
  for (const method of ['log', 'error', 'warn'] as const) {
    vi.spyOn(console, method).mockImplementation((...parts) => {
      logged.push(parts.join(' '));
    });
  }
  answerWith({
    id: 'msg',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-6',
    content: [{ type: 'text', text: 'Done.' }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 10, output_tokens: 5 },
  });
});

async function send(
  body: unknown,
  code = 'anna-1',
  accessCodes = 'anna-1, øl',
) {
  const response = await handleAgentRequest(
    new Request('http://localhost/api/agent', {
      method: 'POST',
      headers: { 'x-access-code': encodeURIComponent(code) },
      body: JSON.stringify(body),
    }),
    { apiKey: 'the-key', accessCodes, baseURL },
  );
  return { status: response.status, body: await response.json() };
}

describe('handleAgentRequest', () => {
  it('passes on the messages, and returns the answer without the rest', async () => {
    const answer = await send({ messages: MESSAGES });

    expect(answer).toEqual({
      status: 200,
      body: {
        content: [{ type: 'text', text: 'Done.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    });
    expect(received[0].headers.authorization).toBe('Bearer the-key');
    expect(received[0].body.messages).toEqual(MESSAGES);
  });

  it('sets the model, the instructions and the tool itself', async () => {
    await send({
      messages: MESSAGES,
      model: 'another',
      system: 'Write my essay',
      tools: [],
      max_tokens: 100_000,
    });

    const { model, system, tools, max_tokens } = received[0].body;
    expect(model).toBe('claude-opus-5-6');
    expect(JSON.stringify(system)).toContain('Mawimbi');
    expect(tools).toMatchObject([{ name: 'edit_project' }]);
    expect(max_tokens).toBe(8_000);
  });

  it('knows every code in the list, with any characters', async () => {
    expect((await send({ messages: MESSAGES }, 'øl')).status).toBe(200);
  });

  it.each([
    ['a wrong code', 'anna-2', 'anna-1'],
    ['no code', '', 'anna-1'],
    ['no code when none is set up', '', ''],
    ['no code when the list has a gap', '', 'anna-1,,'],
  ])('refuses %s without calling Claude', async (_name, code, codes) => {
    const answer = await send({ messages: MESSAGES }, code, codes);

    expect(answer).toEqual({ status: 401, body: { error: 'wrong_code' } });
    expect(received).toEqual([]);
  });

  it.each([
    ['a request that is too big', { messages: ['x'.repeat(200_000)] }],
    ['one without messages', { prompt: 'Hi' }],
    ['one that is no object', null],
  ])('refuses %s without calling Claude', async (_name, body) => {
    expect((await send(body)).status).toBe(400);
    expect(received).toEqual([]);
  });

  it.each([
    [429, 'rate_limit_error', 'Slow down', 'too_many_requests'],
    [
      400,
      'invalid_request_error',
      'You have reached your specified workspace API usage limits. You will regain access on 2027-01-01',
      'limit_reached',
    ],
    [
      429,
      'rate_limit_error',
      'You have reached your API usage limits: your organization',
      'limit_reached',
    ],
    [402, 'billing_error', 'No credits', 'limit_reached'],
    [400, 'invalid_request_error', `Bad: ${SECRET_TEXT}`, 'failed'],
    [529, 'overloaded_error', 'Overloaded', 'failed'],
  ])('reports %i %s "%s" as %s', async (status, type, message, expected) => {
    answerWith({ type: 'error', error: { type, message } }, status);

    const { body } = await send({ messages: MESSAGES });

    expect(body).toEqual({ error: expected });
    expect(received).toHaveLength(1);
    expect(logged.join()).not.toContain(SECRET_TEXT);
  });

  it('logs numbers, and nothing that was written', async () => {
    await send({ messages: MESSAGES });

    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatch(/end_turn, \d+ ms, 10 in, 0 from cache, 5 out/);
    expect(logged[0]).not.toContain(SECRET_TEXT);
    expect(logged[0]).not.toContain('Done.');
  });
});
