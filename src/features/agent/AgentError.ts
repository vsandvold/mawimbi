export type AgentErrorReason =
  | 'offline'
  | 'signedOut'
  | 'tooManyRequests'
  | 'limitReached'
  | 'timeout'
  | 'failed';

/** Why a request got no answer from the server. */
class AgentError extends Error {
  constructor(
    readonly reason: AgentErrorReason,
    options?: ErrorOptions,
  ) {
    super(`The agent did not answer: ${reason}`, options);
  }
}

export default AgentError;
