// The agent on the live site (spec 012, decision 1). In development,
// `server/agentDevServer.ts` takes its place.

import { handleAgentRequest } from '../../server/agentHandler';
import { isInvited } from '../../server/identity';

export default (request: Request): Promise<Response> =>
  handleAgentRequest(request, {
    apiKey: process.env.MAWIMBI_CLAUDE_KEY,
    // Netlify sets it to the site's main address.
    isAllowed: (request) => isInvited(request, process.env.URL!),
  });

// Netlify reads this without running the file, so it can hold no constants.
export const config = {
  path: '/api/agent',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
