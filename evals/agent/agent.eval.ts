// Run with `npm run eval:agent`. See README.md in this folder.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'vitest';
import { formatReport } from './report';
import { REQUESTS } from './requests';
import { runEvaluation } from './runEvaluation';
import { IDLE_MODEL, RIGHT_MODEL } from './scriptedModels';

const MODELS = [RIGHT_MODEL, IDLE_MODEL];
const RESULTS_FOLDER = path.join(import.meta.dirname, 'results');

const modelName = process.env.AGENT_EVAL_MODEL ?? RIGHT_MODEL.name;
const runsPerRequest = Number(process.env.AGENT_EVAL_RUNS ?? 3);

it(`evaluates ${modelName}`, async () => {
  const model = MODELS.find(({ name }) => name === modelName);
  if (!model) {
    const names = MODELS.map(({ name }) => name).join(', ');
    throw new Error(`AGENT_EVAL_MODEL must be one of: ${names}`);
  }
  if (!Number.isInteger(runsPerRequest) || runsPerRequest < 1) {
    throw new Error('AGENT_EVAL_RUNS must be a whole number from 1');
  }

  const results = await runEvaluation(model, REQUESTS, runsPerRequest);

  const report = formatReport(model.name, results);
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const file = path.join(RESULTS_FOLDER, `${model.name}-${timestamp}.md`);
  mkdirSync(RESULTS_FOLDER, { recursive: true });
  writeFileSync(file, report);
  process.stdout.write(`\n${report}\nWritten to ${file}\n`);
});
