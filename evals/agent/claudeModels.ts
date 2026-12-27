// The real models. They cost money and need a key.

import Anthropic from '@anthropic-ai/sdk';
import { askAgent, type AgentModel } from '../../server/agentRequest';
import { createReplyJudge } from './replyJudge';
import { type EvaluatedModel, type Price } from './runEvaluation';

// https://platform.claude.com/docs/en/about-claude/pricing
const OPUS_PRICE: Price = {
  input: 4,
  cacheRead: 0.2,
  cacheWrite: 5,
  output: 20,
};
const SONNET_PRICE: Price = {
  input: 2,
  cacheRead: 0.1,
  cacheWrite: 2.5,
  output: 10,
};

const CLAUDE_MODELS: (AgentModel & { name: string; price: Price })[] = [
  {
    name: 'opus-medium',
    model: 'claude-opus-5-6',
    effort: 'medium',
    price: OPUS_PRICE,
  },
  {
    name: 'opus-low',
    model: 'claude-opus-5-6',
    effort: 'low',
    price: OPUS_PRICE,
  },
  {
    name: 'sonnet-medium',
    model: 'claude-sonnet-5-6',
    effort: 'medium',
    price: SONNET_PRICE,
  },
  {
    name: 'sonnet-low',
    model: 'claude-sonnet-5-6',
    effort: 'low',
    price: SONNET_PRICE,
  },
];

export function createClaudeModels(client: Anthropic): EvaluatedModel[] {
  const judgeReply = createReplyJudge(client, SONNET_PRICE);
  return CLAUDE_MODELS.map(({ name, price, ...agentModel }) => ({
    name,
    price,
    judgeReply,
    createTransport: () => ({
      // Nothing is cancelled here. The signal is left out because Node's
      // `fetch` does not take the one that jsdom makes.
      send: (messages) => askAgent(client, messages, agentModel),
    }),
  }));
}

const CLAUDE_API = 'https://api.anthropic.com';

/**
 * Cloud sessions of Claude Code hide `ANTHROPIC_API_KEY` from the commands
 * they run, so the key has a name of its own there.
 */
export function createClaudeClient(baseURL = CLAUDE_API): Anthropic {
  const apiKey =
    process.env.MAWIMBI_CLAUDE_KEY ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('A real model needs a key in MAWIMBI_CLAUDE_KEY');
  }
  return new Anthropic({ apiKey, baseURL });
}
