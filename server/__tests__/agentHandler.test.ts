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
  isAllowed: () => Promise<boolean> = async () => true,
  headers: Record<string, string> = { origin: 'http://localhost' },
) {
  const response = await handleAgentRequest(
    new Request('http://localhost/api/agent', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
    { apiKey: 'the-key', isAllowed, baseURL },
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

  it('refuses a request without a sign-in, without calling Claude', async () => {
    const answer = await send({ messages: MESSAGES }, async () => false);

    expect(answer).toEqual({ status: 401, body: { error: 'not_signed_in' } });
    expect(received).toEqual([]);
  });

  it('lets nobody in when the sign-in cannot be checked', async () => {
    const answer = await send({ messages: MESSAGES }, async () => {
      throw new Error('Registration is open');
    });

    expect(answer).toEqual({ status: 503, body: { error: 'failed' } });
    expect(received).toEqual([]);
    expect(logged.join()).toContain('Registration is open');
  });

  it.each([
    ['another site', { origin: 'https://evil.example' }],
    ['no site at all', {}],
  ])('refuses a request from %s before it checks the user', async (_, from) => {
    const isAllowed = vi.fn(async () => true);

    const answer = await send({ messages: MESSAGES }, isAllowed, from);

    expect(answer.status).toBe(403);
    expect(isAllowed).not.toHaveBeenCalled();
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
