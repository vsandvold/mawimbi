import { type IncomingMessage, type ServerResponse } from 'node:http';
import { type Connect, loadEnv, type Plugin } from 'vite';
import {
  AGENT_PATH,
  IDENTITY_PATH,
} from '../src/features/agent/agentProtocol.ts';

const HANDLER_PATH = '/server/agentHandler.ts';
/** Means nothing outside this file: the live site asks Netlify Identity. */
const TOKEN = 'development';
const TOKEN_LIFETIME_S = 3600;

/**
 * Serves the agent's handler in development, with a stand-in for Netlify
 * Identity that lets everybody in without asking Google. It takes
 * `MAWIMBI_CLAUDE_KEY` from the environment or from `.env.local`.
 */
export function agentDevServer(): Plugin {
  return {
    name: 'agent-dev-server',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '');
      server.middlewares.use(IDENTITY_PATH, answerAsIdentity);
      server.middlewares.use(AGENT_PATH, async (request, response) => {
        try {
          // Loaded with the first request, and again after a change.
          const { handleAgentRequest } = (await server.ssrLoadModule(
            HANDLER_PATH,
          )) as typeof import('./agentHandler');
          const answer = await handleAgentRequest(await toRequest(request), {
            apiKey: env.MAWIMBI_CLAUDE_KEY,
            isAllowed: async ({ headers }) =>
              headers.get('authorization') === `Bearer ${TOKEN}`,
          });
          response.statusCode = answer.status;
          response.setHeader('content-type', 'application/json');
          response.end(await answer.text());
        } catch (error) {
          console.error('[agent]', error);
          response.statusCode = 500;
          response.end('{"error":"failed"}');
        }
      });
    },
  };
}

function answerAsIdentity(
  request: Connect.IncomingMessage,
  response: ServerResponse,
): void {
  const answer = {
    access_token: TOKEN,
    refresh_token: TOKEN,
    expires_in: String(TOKEN_LIFETIME_S),
  };
  if (request.url?.startsWith('/authorize')) {
    response.writeHead(302, { location: `/#${new URLSearchParams(answer)}` });
    response.end();
    return;
  }
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(answer));
}

async function toRequest(request: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const { method, headers } = request;
  return new Request(new URL(AGENT_PATH, `http://${headers.host}`), {
    method,
    headers: headers as Record<string, string>,
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });
}
