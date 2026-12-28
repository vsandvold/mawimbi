// What the live site needs from others: its own files at Netlify, and the
// models, which two other sites hold. If one of them moves, no code here
// changes and no test fails, but instruments or lyrics are no longer found.
// Reads only headers of the large files. Runs daily on GitHub
// (live.yml), or by hand:
//
//   node scripts/check-live-site.mjs [https://another-address]
import { readFileSync } from 'node:fs';

const SITE = process.argv[2] ?? 'https://mawimbi.netlify.app';
const TIMEOUT_MS = 30_000;
// A page that says "not found" is far smaller than any model.
const MIN_MODEL_BYTES = 100_000;

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

let hasFailed = false;
function check(name, problem) {
  console.log(
    `${problem ? 'FAILED' : 'ok    '} ${name}${problem ? `: ${problem}` : ''}`,
  );
  hasFailed ||= Boolean(problem);
}

async function request(url, method) {
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    return await fetch(url, { method, signal });
  } catch (error) {
    return { ok: false, status: error.cause?.code ?? error.message };
  }
}

async function checkModel(name, url) {
  const response = await request(url, 'HEAD');
  if (!response.ok) return check(name, response.status);
  const bytes = Number(response.headers.get('content-length'));
  check(name, !(bytes >= MIN_MODEL_BYTES) && `only ${bytes} bytes`);
}

const page = await request(SITE, 'GET');
check('Page', !page.ok && page.status);
if (page.ok) {
  const script = (await page.text()).match(/src="([^"]+\.js)"/)?.[1];
  const response = script && (await request(new URL(script, SITE), 'HEAD'));
  const type = response?.ok && response.headers.get('content-type');
  check(
    'Its script',
    !type?.includes('javascript') && (type || response?.status || 'none'),
  );
}

const modelPaths = new Set(
  read(
    '../src/features/classification/InstrumentClassificationService.ts',
  ).match(/\/models\/[\w./-]+\.onnx/g),
);
check('Instrument models are named in the code', !modelPaths.size && 'none');
for (const path of modelPaths) {
  await checkModel(path.split('/').at(-1), new URL(path, SITE));
}

// The names that transformers.js gives to files of the type "q8".
const whisper = read(
  '../src/features/transcription/transcription.worker.ts',
).match(/DEFAULT_MODEL_ID = '([^']+)'/)?.[1];
check('Lyrics model is named in the code', !whisper && 'none');
for (const part of whisper ? ['encoder_model', 'decoder_model_merged'] : []) {
  const file = `${part}_quantized.onnx`;
  await checkModel(
    `Lyrics ${file}`,
    `https://huggingface.co/${whisper}/resolve/main/onnx/${file}`,
  );
}
process.exit(hasFailed ? 1 : 0);
