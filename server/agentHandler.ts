// The only server code of Mawimbi: it holds the key and calls Claude (spec 012,
// decision 1). The browser sends messages and nothing else. Model, instructions
// and tool are set here, so that this runs Mawimbi's agent and not any other.

import { createHash, timingSafeEqual } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import {
  ACCESS_CODE_HEADER,
  type AgentServerError,
} from '../src/features/agent/agentProtocol';
import { type AgentAnswer } from '../src/features/agent/AgentTransport';
import { EDIT_TOOL_DEFINITION } from '../src/features/agent/editToolDefinition';
import { AGENT_INSTRUCTIONS } from './agentInstructions';

const MODEL = 'claude-opus-5-6';
const MAX_ANSWER_TOKENS = 8_000;
const MAX_REQUEST_BYTES = 200_000;
// Netlify stops the function after 60 s, and then nobody hears why.
const TIMEOUT_MS = 55_000;
// Said here, because Netlify can point the SDK's own setting at its paid service.
const CLAUDE_API = 'https://api.anthropic.com';

export type AgentHandlerOptions = {
  apiKey: string | undefined;
  /** One per person, separated by commas */
  accessCodes: string | undefined;
  /** For tests: a stand-in for the Claude API */
  baseURL?: string;
};

export async function handleAgentRequest(
  request: Request,
  { apiKey, accessCodes, baseURL = CLAUDE_API }: AgentHandlerOptions,
): Promise<Response> {
  if (request.method !== 'POST') return refuse(405, 'failed');
  if (!isKnownCode(request.headers.get(ACCESS_CODE_HEADER), accessCodes)) {
    return refuse(401, 'wrong_code');
  }
  if (!apiKey) {
    console.error('[agent] There is no API key');
    return refuse(503, 'failed');
  }
  const messages = await readMessages(request);
  if (messages === null) return refuse(400, 'failed');

  const start = Date.now();
  const log = (outcome: string, usage?: AgentAnswer['usage']) =>
    console.log(
      `[agent] ${outcome}, ${Date.now() - start} ms, ` +
        `${usage?.input_tokens ?? 0} in, ` +
        `${usage?.cache_read_input_tokens ?? 0} from cache, ` +
        `${usage?.output_tokens ?? 0} out`,
    );

  const client = new Anthropic({
    apiKey,
    baseURL,
    timeout: TIMEOUT_MS,
    // A second try would not fit into the time.
    maxRetries: 0,
  });
  try {
    const answer = await client.beta.messages.create({
      model: MODEL,
      max_tokens: MAX_ANSWER_TOKENS,
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
      system: AGENT_INSTRUCTIONS,
      tools: [EDIT_TOOL_DEFINITION],
      messages,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    const { content, stop_reason, usage } = answer;
    log(String(stop_reason), usage);
    return Response.json({ content, stop_reason, usage } satisfies AgentAnswer);
  } catch (error) {
    const reason = readError(error);
    // The message of an error can quote what was sent.
    const status = error instanceof Anthropic.APIError ? error.status : null;
    log(`${reason} (${status ?? 'no answer'})`);
    return refuse(reason === 'too_many_requests' ? 429 : 502, reason);
  }
}

function refuse(status: number, error: AgentServerError): Response {
  return Response.json({ error }, { status });
}

function isKnownCode(sent: string | null, accessCodes = ''): boolean {
  const codes = accessCodes
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
  const sentHash = hash(sent ?? '');
  // Every code is compared, so that the time says nothing about them.
  const matches = codes.filter((code) =>
    timingSafeEqual(hash(encodeURIComponent(code)), sentHash),
  );
  return matches.length > 0;
}

function hash(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}

async function readMessages(
  request: Request,
): Promise<Anthropic.Beta.BetaMessageParam[] | null> {
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_REQUEST_BYTES) return null;
  try {
    const { messages } = JSON.parse(new TextDecoder().decode(body));
    return Array.isArray(messages) ? messages : null;
  } catch {
    return null;
  }
}

/** https://platform.claude.com/docs/en/api/rate-limits#spend-limits */
function readError(error: unknown): AgentServerError {
  if (!(error instanceof Anthropic.APIError)) return 'failed';
  const isSpendLimit =
    error.message.includes('API usage limits') || error.status === 402;
  if (isSpendLimit) return 'limit_reached';
  return error instanceof Anthropic.RateLimitError
    ? 'too_many_requests'
    : 'failed';
}
