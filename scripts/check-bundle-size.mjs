// Spec 010, "Performance budget": the code that String mode adds to the
// project page, without the worker. Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ASSETS = 'dist/assets';
const LIMIT_KB = 20;

const files = readdirSync(ASSETS).filter((name) =>
  /^StringTimeline-.*\.(js|css)$/.test(name),
);
if (!files.some((name) => name.endsWith('.js'))) {
  console.error('String mode has no chunk of its own. Has it been renamed?');
  process.exit(1);
}

const bytes = files
  .map((name) => gzipSync(readFileSync(join(ASSETS, name))).length)
  .reduce((sum, size) => sum + size, 0);
const kb = (bytes / 1000).toFixed(1);
console.log(`String mode: ${kb} KB gzip, limit ${LIMIT_KB} KB`);
if (bytes > LIMIT_KB * 1000) process.exit(1);
