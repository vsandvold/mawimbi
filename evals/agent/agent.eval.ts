// Run with `npm run eval:agent`. See README.md in this folder.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { it, vi } from 'vitest';
import { createClaudeClient, createClaudeModels } from './claudeModels';
import { formatReport } from './report';
import { REQUESTS } from './requests';
import { runEvaluation } from './runEvaluation';
import { IDLE_MODEL, RIGHT_MODEL } from './scriptedModels';

const SCRIPTED_MODELS = [RIGHT_MODEL, IDLE_MODEL];
const RESULTS_FOLDER = path.join(import.meta.dirname, 'results');
const PARALLEL_RUNS = 4;

const REQUEST_SETS = {
  all: REQUESTS,
  tuning: REQUESTS.filter(({ isHeldOut }) => !isHeldOut),
  'held-out': REQUESTS.filter(({ isHeldOut }) => isHeldOut),
};

const modelName = process.env.AGENT_EVAL_MODEL ?? RIGHT_MODEL.name;
const runsPerRequest = Number(process.env.AGENT_EVAL_RUNS ?? 3);
const setName = process.env.AGENT_EVAL_SET ?? 'all';
const ids = process.env.AGENT_EVAL_IDS;
const maxDollars = Number(process.env.AGENT_EVAL_MAX_DOLLARS ?? 3);

it(`evaluates ${modelName}`, async () => {
  if (!Number.isInteger(runsPerRequest) || runsPerRequest < 1) {
    throw new Error('AGENT_EVAL_RUNS must be a whole number from 1');
  }
  if (!(maxDollars > 0)) {
    throw new Error('AGENT_EVAL_MAX_DOLLARS must be a number above 0');
  }
  const requests = findRequests();
  const model = findModel();

  const results = await runEvaluation(model, requests, runsPerRequest, {
    parallelRuns: PARALLEL_RUNS,
    maxDollars,
  });

  const missing = requests.length * runsPerRequest - results.length;
  const warning =
    missing > 0
      ? `**Stopped at $${maxDollars}: ${missing} runs are missing.**\n\n`
      : '';
  const title = `${model.name}, requests: ${ids ?? setName}`;
  const report = warning + formatReport(title, results);
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const name = `${model.name}-${ids ? 'some' : setName}-${timestamp}`;
  const file = path.join(RESULTS_FOLDER, `${name}.md`);
  mkdirSync(RESULTS_FOLDER, { recursive: true });
  writeFileSync(file, report);
  process.stdout.write(`\n${report}\nWritten to ${file}\n`);
});

/** Single ones cost little, so try those first. */
function findRequests() {
  if (!ids) return pick(REQUEST_SETS, setName, 'AGENT_EVAL_SET');
  const byId = Object.fromEntries(REQUESTS.map((r) => [String(r.id), r]));
  return ids.split(',').map((id) => pick(byId, id.trim(), 'AGENT_EVAL_IDS'));
}

function findModel() {
  const scripted = SCRIPTED_MODELS.find(({ name }) => name === modelName);
  if (scripted) return scripted;

  // The SDK refuses to run in a browser, which is what jsdom looks like.
  vi.stubGlobal('window', undefined);
  const models = createClaudeModels(createClaudeClient());
  const byName = Object.fromEntries(models.map((model) => [model.name, model]));
  return pick(byName, modelName, 'AGENT_EVAL_MODEL');
}

function pick<T>(
  choices: Record<string, T>,
  name: string,
  variable: string,
): T {
  if (!Object.hasOwn(choices, name)) {
    const names = Object.keys(choices).join(', ');
    throw new Error(`${variable} must be one of: ${names}`);
  }
  return choices[name];
}
