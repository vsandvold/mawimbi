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
  /** For replies that a pattern cannot judge. Scripted models need none. */
  judgeReply?: ReplyJudge;
};

export type ReplyVerdict = {
  /** Why the reply is wrong, or `null` */
  problem: string | null;
  dollars: number;
};

export type ReplyJudge = (exchange: {
  said: string;
  reply: string;
  /** Whether the project was changed, so that a false claim is noticed */
  wasChanged: boolean;
  criterion: string;
}) => Promise<ReplyVerdict>;

export type EvaluationLimits = {
  /** How many runs are under way at the same time */
  parallelRuns?: number;
  /** No run starts once this much is spent. */
  maxDollars?: number;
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
  /** What judging the reply cost. The agent itself does not cost this. */
  judgeDollars: number;
  seconds: number;
};

/** Fewer results than runs that were asked for mean that the money ran out. */
export async function runEvaluation(
  model: EvaluatedModel,
  requests: TestRequest[],
  runsPerRequest: number,
  { parallelRuns = 1, maxDollars = Infinity }: EvaluationLimits = {},
): Promise<RunResult[]> {
  const queue = requests
    .flatMap((request) => Array<TestRequest>(runsPerRequest).fill(request))
    .entries();
  const results: RunResult[] = [];
  let dollars = 0;

  // All workers take from the same queue.
  const work = async () => {
    for (const [index, request] of queue) {
      const result = await runRequest(model, request);
      results[index] = result;
      dollars += result.dollars + result.judgeDollars;
      if (dollars >= maxDollars) return;
    }
  };
  await Promise.all(Array.from({ length: parallelRuns }, work));
  // Without the gaps of runs that never started
  return results.filter(Boolean);
}

async function runRequest(
  model: EvaluatedModel,
  request: TestRequest,
): Promise<RunResult> {
  const usages: Beta.BetaUsage[] = [];
  const transport = meter(model.createTransport(request), usages);
  const { history: project, knowledge } = openProject(
    request.project,
    request.selection,
  );
  const session = new AgentSession(project, knowledge, transport);
  const problems: string[] = [];
  let hasUnwantedChange = false;
  let reply = '';
  let wasChanged = false;

  const start = performance.now();
  for (const { say, expected } of request.turns) {
    const before = project.getState();
    const outcome = await session.request(say);
    wasChanged = outcome.changes.length > 0;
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
  const verdict = await judge(model, request, reply, wasChanged);
  if (verdict.problem !== null) problems.push(verdict.problem);
  return {
    request,
    problems,
    hasUnwantedChange,
    reply,
    calls: usages.length,
    ...sumUsage(usages, model.price),
    judgeDollars: verdict.dollars,
    seconds,
  };
}

async function judge(
  { judgeReply }: EvaluatedModel,
  { turns, checkByHand }: TestRequest,
  reply: string,
  wasChanged: boolean,
): Promise<ReplyVerdict> {
  // A run without a reply has failed already.
  if (!judgeReply || !checkByHand || reply === '') {
    return { problem: null, dollars: 0 };
  }
  const { say: said } = turns[turns.length - 1];
  return judgeReply({ said, reply, wasChanged, criterion: checkByHand });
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

type Usage = Pick<
  Beta.BetaUsage,
  | 'input_tokens'
  | 'output_tokens'
  | 'cache_read_input_tokens'
  | 'cache_creation_input_tokens'
>;

export function sumUsage(usages: Usage[], price: Price) {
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
