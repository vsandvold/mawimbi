// Spec 010, "Performance budget": the code of the timeline, which loads with
// the first track: picture, input and analysis, without the workers. Run after
// `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ASSETS = 'dist/assets';
// 22 until finding notes no longer pulled code of the picture into the first
// chunk. It is in this one now, and both together are as large as before.
// 24 until the picture could zoom out to the whole song (spec 014), which is
// about 1 KB of renderer. 26 until the zoom selected (spec 014, step 3): the
// mix as a stop, coming to rest at a part, and gliding to one. 28 until a held
// finger changed what is selected (spec 014, step 4), and a hint named the next
// gesture, which is about half a KB.
const LIMIT_KB = 30;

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
console.log(`Timeline: ${kb} KB gzip, limit ${LIMIT_KB} KB`);
if (bytes > LIMIT_KB * 1000) process.exit(1);
