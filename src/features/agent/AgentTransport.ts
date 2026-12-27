import type { Beta } from '@anthropic-ai/sdk/resources';

export type AgentMessage = Beta.BetaMessageParam;

export type AgentAnswer = Pick<
  Beta.BetaMessage,
  'content' | 'stop_reason' | 'usage'
>;

/**
 * The way to the model. It knows about the server, the model, the instructions
 * and the definition of the tool; the loop knows none of that (spec 012,
 * decision 1).
 */
export type AgentTransport = {
  /** Rejects when there is no answer, also once `signal` is aborted. */
  send(messages: AgentMessage[], signal: AbortSignal): Promise<AgentAnswer>;
};
