import AgentError, { type AgentErrorReason } from './AgentError';
import { AGENT_PATH, type AgentServerError } from './agentProtocol';
import { type AgentAnswer, type AgentTransport } from './AgentTransport';

// As long as the server itself may take.
const TIMEOUT_MS = 60_000;

const REASONS = new Map<unknown, AgentErrorReason>(
  Object.entries({
    not_signed_in: 'signedOut',
    too_many_requests: 'tooManyRequests',
    limit_reached: 'limitReached',
    failed: 'failed',
  } satisfies Record<AgentServerError, AgentErrorReason>),
);
// Netlify limits requests by itself, without a body of ours.
const TOO_MANY_REQUESTS_STATUS = 429;

/** Mawimbi's own server, which holds the key and calls the model. */
export function createServerTransport(
  getAccessToken: (signal: AbortSignal) => Promise<string>,
): AgentTransport {
  return {
    async send(messages, signal) {
      const timeout = AbortSignal.timeout(TIMEOUT_MS);
      const stop = AbortSignal.any([signal, timeout]);
      try {
        const token = await getAccessToken(stop);
        const response = await fetch(AGENT_PATH, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ messages }),
          signal: stop,
        });
        return await readAnswer(response);
      } catch (error) {
        if (error instanceof AgentError) throw error;
        const reason = timeout.aborted ? 'timeout' : 'offline';
        throw new AgentError(reason, { cause: error });
      }
    },
  };
}

async function readAnswer(response: Response): Promise<AgentAnswer> {
  const text = await response.text();
  const body = parseJson(text);
  // Without the function, the site answers every address with its own page.
  if (response.ok && isAnswer(body)) return body;

  const reason =
    REASONS.get(body?.error) ??
    (response.status === TOO_MANY_REQUESTS_STATUS
      ? 'tooManyRequests'
      : 'failed');
  throw new AgentError(reason);
}

function parseJson(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isAnswer(body: unknown): body is AgentAnswer {
  return Array.isArray((body as AgentAnswer | null)?.content);
}
