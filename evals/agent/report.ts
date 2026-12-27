import { type RunResult } from './runEvaluation';

const TARGET = 0.9;

/** The result of an evaluation as Markdown. */
export function formatReport(modelName: string, results: RunResult[]): string {
  const heldOut = results.filter(({ request }) => request.isHeldOut);
  const others = results.filter(({ request }) => !request.isHeldOut);
  const unwanted = results.filter((result) => result.hasUnwantedChange);
  const seconds = results.map((result) => result.seconds);
  const requests = Map.groupBy(results, ({ request }) => request);

  return [
    `# Evaluation of ${modelName}`,
    '',
    `- All: ${formatPassed(results)}`,
    `- Used for tuning: ${formatPassed(others)}`,
    `- Held out: ${formatPassed(heldOut)}`,
    `- Changed something when nothing should change: ${unwanted.length} (target: 0)`,
    `- Cost: $${sum(results, 'dollars').toFixed(2)}, and $${sum(results, 'judgeDollars').toFixed(2)} for judging replies`,
    `- Nine of ten runs took at most ${getPercentile(seconds, 0.9).toFixed(1)} s`,
    '',
    '| # | Request | Passed | Calls | Tokens in | Tokens out | Cost | Seconds |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...[...requests.values()].map(formatRow),
    '',
    'H: held out. Calls, tokens, cost and seconds are the average of the runs.',
    ...formatDetails(others, ''),
    // Last, so that whoever tunes the instructions can stop reading here
    ...formatDetails(heldOut, ', held out'),
    '',
  ].join('\n');
}

/** The share of runs that passed, from 0 to 1. */
export function getPassRate(results: RunResult[]): number {
  return countPassed(results) / results.length;
}

function countPassed(results: RunResult[]): number {
  return results.filter(({ problems }) => problems.length === 0).length;
}

function formatPassed(results: RunResult[]): string {
  if (results.length === 0) return 'no runs';
  const rate = getPassRate(results);
  // Rounded down, so that 89.9 % does not read as the target.
  const percent = Math.floor(rate * 100);
  const verdict = rate >= TARGET ? 'met' : 'missed';
  return `${percent} % (${countPassed(results)} of ${results.length} runs; target of ${TARGET * 100} % ${verdict})`;
}

function formatRow(runs: RunResult[]): string {
  const average = (key: NumericKey) => sum(runs, key) / runs.length;
  const cells = [
    formatId(runs[0]),
    formatTurns(runs[0]),
    `${countPassed(runs)}/${runs.length}`,
    average('calls').toFixed(1),
    average('inputTokens').toFixed(0),
    average('outputTokens').toFixed(0),
    `$${average('dollars').toFixed(4)}`,
    average('seconds').toFixed(1),
  ];
  return `| ${cells.join(' | ')} |`;
}

function formatDetails(results: RunResult[], suffix: string): string[] {
  return [
    ...formatList(`Failed runs${suffix}`, results.flatMap(formatFailure)),
    ...formatList(
      `Replies to check by hand${suffix}`,
      results.flatMap(formatReply),
    ),
  ];
}

function formatFailure(result: RunResult): string[] {
  if (result.problems.length === 0) return [];
  return [
    `${formatId(result)} ${formatTurns(result)}: ${result.problems.join('; ')}. Reply: ${quote(result.reply)}`,
  ];
}

function formatReply(result: RunResult): string[] {
  const { checkByHand } = result.request;
  if (!checkByHand) return [];
  return [
    `${formatId(result)} ${formatTurns(result)} (${checkByHand}): ${quote(result.reply)}`,
  ];
}

function formatList(title: string, lines: string[]): string[] {
  if (lines.length === 0) return [];
  return ['', `## ${title}`, '', ...lines.map((line) => `- ${line}`)];
}

const formatId = ({ request }: RunResult) =>
  `${request.id}${request.isHeldOut ? ' H' : ''}`;
const formatTurns = ({ request }: RunResult) =>
  request.turns.map(({ say }) => say).join(' → ');
const quote = (text: string) => JSON.stringify(text);

type NumericKey =
  | 'calls'
  | 'inputTokens'
  | 'outputTokens'
  | 'dollars'
  | 'judgeDollars'
  | 'seconds';

function sum(results: RunResult[], key: NumericKey): number {
  return results.reduce((total, result) => total + result[key], 0);
}

function getPercentile(values: number[], share: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
}
