// What belongs to the agent's server must not be in the files that every
// visitor downloads: the name of the key, the SDK, the instructions (spec 012,
// goal 7). Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const instructions = readFileSync('server/agentInstructions.ts', 'utf8');
const [, firstSentence] = /AGENT_INSTRUCTIONS = `([^.`]+)\./.exec(instructions);
const FORBIDDEN = {
  'the name of the key': 'MAWIMBI_CLAUDE_KEY',
  'the SDK': 'api.anthropic.com',
  'the instructions': firstSentence,
};
/** Shows that the search looks in the right place. */
const EXPECTED = '/api/agent';

const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
const contents = files.map((file) => [file, readFileSync(file)]);

const problems = Object.entries(FORBIDDEN).flatMap(([name, text]) =>
  contents
    .filter(([, content]) => content.includes(text))
    .map(([file]) => `${file} holds ${name}`),
);
if (!contents.some(([, content]) => content.includes(EXPECTED))) {
  problems.push('The build does not hold the agent at all');
}

for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exit(1);
console.log(`Agent: nothing of the server is in ${files.length} files`);
