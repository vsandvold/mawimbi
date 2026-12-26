// The audio worklets of a production build are plain JavaScript. A worklet
// that the bundler does not recognise is copied as TypeScript, which no
// browser loads. Nobody notices, because recording then falls back to a less
// exact way. Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';

const ASSETS = 'dist/assets';
const PROCESSORS = ['recording-processor', 'analysis-processor'];
const TYPESCRIPT_AS_VIDEO = 'data:video/mp2t;base64,';

const names = readdirSync(ASSETS);
const sources = new Map(
  names
    .filter((name) => /\.[jt]s$/.test(name))
    .map((name) => [name, readFileSync(join(ASSETS, name), 'utf8')]),
);
const problems = [];

for (const [name, source] of sources) {
  if (name.endsWith('.ts')) problems.push(`${name} is TypeScript`);
  if (source.includes(TYPESCRIPT_AS_VIDEO)) {
    problems.push(`${name} holds a TypeScript file as a data URL`);
  }
}
for (const processor of PROCESSORS) {
  const registers = new RegExp(`registerProcessor\\([\`'"]${processor}`);
  const found = [...sources].find(([, source]) => registers.test(source));
  if (!found) {
    problems.push(`No file registers ${processor}`);
    continue;
  }
  try {
    new Script(found[1].replace(/export\s*\{[^}]*\};?\s*$/, ''));
  } catch (error) {
    problems.push(`${found[0]} does not parse: ${error.message}`);
  }
}

for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exit(1);
console.log(`Worklets: ${PROCESSORS.join(' and ')} are JavaScript`);
