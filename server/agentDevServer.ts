import { loadEnv, type Plugin } from 'vite';
import { AGENT_PATH } from '../src/features/agent/agentProtocol.ts';

const HANDLER_PATH = '/server/agentHandler.ts';

/**
 * Serves the agent's handler in development. It takes `ANTHROPIC_API_KEY` and
 * `AGENT_ACCESS_CODES` from the environment or from `.env.local`.
 */
export function agentDevServer(): Plugin {
  return {
    name: 'agent-dev-server',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '');
      server.middlewares.use(AGENT_PATH, async (request, response) => {
        try {
          // Loaded with the first request, and again after a change.
          const { handleAgentRequest } = (await server.ssrLoadModule(
            HANDLER_PATH,
          )) as typeof import('./agentHandler');
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(chunk);
          const hasBody = chunks.length > 0;
          const answer = await handleAgentRequest(
            new Request(new URL(AGENT_PATH, 'http://localhost'), {
              method: request.method,
              headers: request.headers as Record<string, string>,
              body: hasBody ? Buffer.concat(chunks) : undefined,
            }),
            {
              apiKey: env.ANTHROPIC_API_KEY,
              accessCodes: env.AGENT_ACCESS_CODES,
            },
          );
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
