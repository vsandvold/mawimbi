import type Anthropic from '@anthropic-ai/sdk';
import { EDIT_TOOL_DEFINITION } from '../src/features/agent/editToolDefinition';
import { type AgentMessage } from '../src/features/agent/AgentTransport';
import { AGENT_INSTRUCTIONS } from './agentInstructions';

const MAX_ANSWER_TOKENS = 8_000;

export type AgentModel = {
  model: Anthropic.Model;
  effort: 'low' | 'medium' | 'high';
};

/** What the live agent runs on (spec 012, decision 4) */
export const LIVE_AGENT_MODEL: AgentModel = {
  model: 'claude-opus-5-6',
  effort: 'medium',
};

/**
 * The one way in which Claude is asked, so that the evaluation measures what
 * the server does.
 */
export function askAgent(
  client: Anthropic,
  messages: AgentMessage[],
  { model, effort }: AgentModel,
): Promise<Anthropic.Beta.BetaMessage> {
  return client.beta.messages.create({
    model,
    max_tokens: MAX_ANSWER_TOKENS,
    output_config: { effort },
    // Twice: here for the conversation, and below for the tool and the
    // instructions, which every conversation shares.
    cache_control: { type: 'ephemeral' },
    system: [
      {
        type: 'text',
        text: AGENT_INSTRUCTIONS,
        cache_control: { type: 'ephemeral' },
      },
    ],
    tools: [EDIT_TOOL_DEFINITION],
    messages,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
}
