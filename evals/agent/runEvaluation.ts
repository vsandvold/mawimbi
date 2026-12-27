import type { Beta } from '@anthropic-ai/sdk/resources';
import AgentSession from '../../src/features/agent/AgentSession';
import { type AgentTransport } from '../../src/features/agent/AgentTransport';
import type ProjectHistory from '../../src/features/project/ProjectHistory';
import { judgeProject } from './judge';
import { openProject } from './projects';
import { type TestRequest } from './requests';

/** In dollars per million tokens */
export type Price = {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
};

export type EvaluatedModel = {
  name: string;
  price: Price;
  /** A real model has no use for the request, a scripted one looks it up. */
  createTransport(request: TestRequest): AgentTransport;
};

export type RunResult = {
  request: TestRequest;
  /** Why the run failed. Empty if it passed */
  problems: string[];
  /** Something changed although nothing should. The worst kind of failure */
  hasUnwantedChange: boolean;
  reply: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  dollars: number;
  seconds: number;
};

export async function runEvaluation(
  model: EvaluatedModel,
  requests: TestRequest[],
  runsPerRequest: number,
): Promise<RunResult[]> {
  const results: RunResult[] = [];
  for (const request of requests) {
    for (let run = 0; run < runsPerRequest; run++) {
      results.push(await runRequest(model, request));
    }
  }
  return results;
}

async function runRequest(
  model: EvaluatedModel,
  request: TestRequest,
): Promise<RunResult> {
  const usages: Beta.BetaUsage[] = [];
  const transport = meter(model.createTransport(request), usages);
  const project = openProject(request.project);
  const session = new AgentSession(project, transport);
  const problems: string[] = [];
  let hasUnwantedChange = false;
  let reply = '';

  const start = performance.now();
  for (const { say, expected } of request.turns) {
    const before = project.getState();
    const outcome = await session.request(say);
    const projectProblems = judgeProject(before, project.getState(), expected);
    problems.push(...projectProblems, ...checkUndo(project, before));
    if (expected === 'unchanged' && projectProblems.length > 0) {
      hasUnwantedChange = true;
    }
    if (outcome.status === 'answered') {
      reply = outcome.reply;
    } else {
      reply = '';
      const reason = 'error' in outcome ? `: ${String(outcome.error)}` : '';
      problems.push(`ended as ${outcome.status}${reason}`);
    }
  }
  const seconds = (performance.now() - start) / 1000;

  for (const pattern of request.mentions ?? []) {
    if (!pattern.test(reply)) problems.push(`the reply lacks ${pattern}`);
  }
  return {
    request,
    problems,
    hasUnwantedChange,
    reply,
    calls: usages.length,
    ...sumUsage(usages, model.price),
    seconds,
  };
}

function meter(
  transport: AgentTransport,
  usages: Beta.BetaUsage[],
): AgentTransport {
  return {
    async send(messages, signal) {
      const answer = await transport.send(messages, signal);
      usages.push(answer.usage);
      return answer;
    },
  };
}

// Leaves the project as it was, for the next turn.
function checkUndo(
  project: ProjectHistory,
  before: ReturnType<ProjectHistory['getState']>,
): string[] {
  const after = project.getState();
  if (after === before) return [];
  project.undo();
  const problems = judgeProject(before, project.getState(), 'unchanged');
  project.redo();
  return problems.length === 0 ? [] : ['one undo does not reverse it'];
}

const TOKENS_PER_PRICE = 1_000_000;

function sumUsage(usages: Beta.BetaUsage[], price: Price) {
  let inputTokens = 0;
  let outputTokens = 0;
  let dollars = 0;
  for (const usage of usages) {
    const cacheRead = usage.cache_read_input_tokens ?? 0;
    const cacheWrite = usage.cache_creation_input_tokens ?? 0;
    // `input_tokens` holds only what did not go through the cache.
    inputTokens += usage.input_tokens + cacheRead + cacheWrite;
    outputTokens += usage.output_tokens;
    dollars +=
      (usage.input_tokens * price.input +
        cacheRead * price.cacheRead +
        cacheWrite * price.cacheWrite +
        usage.output_tokens * price.output) /
      TOKENS_PER_PRICE;
  }
  return { inputTokens, outputTokens, dollars };
}
