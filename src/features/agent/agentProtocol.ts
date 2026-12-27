// What the app and its server agree on (spec 012, decision 1). Both import it.

export const AGENT_PATH = '/api/agent';
export const ACCESS_CODE_HEADER = 'x-access-code';

/** Why the server gives no answer, as `{ error }` in the body. */
export type AgentServerError =
  'wrong_code' | 'too_many_requests' | 'limit_reached' | 'failed';
