// What the app and its server agree on (spec 012, decision 1). Both import it.

export const AGENT_PATH = '/api/agent';
/** Netlify Identity, which is on the same address as the app. */
export const IDENTITY_PATH = '/.netlify/identity';

/** Why the server gives no answer, as `{ error }` in the body. */
export type AgentServerError =
  'not_signed_in' | 'too_many_requests' | 'limit_reached' | 'failed';
