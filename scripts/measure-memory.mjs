// Measures the memory of the page's process while a long project is opened for
// the first time, when everything has to be analysed, and when it is opened
// again. Linux only, because it reads /proc. Run after `npm run build`:
//
//   node scripts/measure-memory.mjs [--tracks 8] [--seconds 240] [--models DIR]
//                                   [--settle 10]
//
// Without --models, a directory with the .onnx files that are named in
// InstrumentClassificationService, no instrument is recognised.
//
// With --settle 45, the workers have closed again (`IdleTimer`).
//
// It does not wait for the notes, which take many minutes without a graphics
// card. The recordings that wait for them are in memory all the same.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const { values: options } = parseArgs({
  options: {
    tracks: { type: 'string', default: '8' },
    seconds: { type: 'string', default: '240' },
    models: { type: 'string' },
    settle: { type: 'string', default: '10' },
  },
});
const TRACK_COUNT = Number(options.tracks);
const SECONDS = Number(options.seconds);

const PROJECT_ID = 'memory';
const RESULT_STORES = ['percepts', 'rhythms', 'melodies'];
const SAMPLE_INTERVAL_MS = 250;
const SETTLE_MS = Number(options.settle) * 1000;
const TIMEOUT_MS = 15 * 60_000;
const KB_PER_MB = 1024;

const server = await preview({ preview: { port: 0, open: false } });
const browser = await chromium.launch({
  // The timeline needs WebGL2, which is drawn in software here.
  args: ['--disable-gpu', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
try {
  const context = await browser.newContext({
    baseURL: server.resolvedUrls.local[0],
  });
  await context.route('**/models/**/*.onnx', (route) => {
    const fileName = path.basename(route.request().url());
    return options.models
      ? route.fulfill({ path: path.join(options.models, fileName) })
      : route.fulfill({ status: 200, body: '' });
  });
  const bytesPerTrack = await seed(context);
  const soundMB = (TRACK_COUNT * bytesPerTrack) / KB_PER_MB ** 2;
  console.log(
    `${TRACK_COUNT} stereo tracks of ${SECONDS} s: ${soundMB.toFixed(0)} MB of sound`,
  );
  await measureOpening('First opening', context);
  await fillGaps(context);
  await measureOpening('Opened again', context);
} catch (error) {
  console.error('Could not measure.', error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}

/** Opens the project until everything is known about it, then for a while. */
async function measureOpening(name, context) {
  const page = await context.newPage();
  let unrecognised = 0;
  page.on('console', (message) => {
    if (!message.text().includes('Classification failed for track')) return;
    unrecognised++;
    if (options.models) console.warn(`  ${message.text()}`);
  });
  await page.goto('/');
  const pid = await findPageProcess();
  const start = Date.now();
  let peakMB = 0;
  const sample = () => {
    const currentMB = readPrivateMB(pid);
    peakMB = Math.max(peakMB, currentMB);
    return currentMB;
  };
  const timer = setInterval(sample, SAMPLE_INTERVAL_MS);
  try {
    console.log(name);
    await page.goto(`/project/${PROJECT_ID}`);
    let lastProgress = '';
    let progress;
    do {
      if (Date.now() - start > TIMEOUT_MS) throw new Error('It takes too long');
      await page.waitForTimeout(SAMPLE_INTERVAL_MS);
      progress = await page.evaluate(readProgress, {
        projectId: PROJECT_ID,
        stores: RESULT_STORES,
      });
      const text = Object.entries(progress)
        .map(([what, count]) => `${what} ${count}`)
        .join(', ');
      if (text !== lastProgress) report(text);
      lastProgress = text;
    } while (!isComplete(progress, unrecognised));
    await page.waitForTimeout(SETTLE_MS);
    report('settled');
    console.log(`  Highest: ${peakMB.toFixed(0)} MB`);
  } finally {
    clearInterval(timer);
    await page.close();
  }

  function report(what) {
    const seconds = ((Date.now() - start) / 1000).toFixed(0);
    console.log(`  ${seconds} s: ${sample().toFixed(0)} MB, ${what}`);
  }
}

function isComplete({ percepts, rhythms, instruments }, unrecognised) {
  return (
    percepts === TRACK_COUNT &&
    rhythms === TRACK_COUNT &&
    instruments + unrecognised >= TRACK_COUNT
  );
}

async function findPageProcess() {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  await session.detach();
  const pages = processInfo.filter(({ type }) => type === 'renderer');
  if (pages.length === 0) throw new Error('The page has no process');
  return pages.reduce((a, b) =>
    readPrivateMB(a.id) > readPrivateMB(b.id) ? a : b,
  ).id;
}

/** Memory that belongs to this process alone. */
function readPrivateMB(pid) {
  const rollup = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8');
  const sizes = rollup.matchAll(/^Private_(?:Clean|Dirty):\s+(\d+) kB$/gm);
  return [...sizes].reduce((sum, [, kB]) => sum + Number(kB), 0) / KB_PER_MB;
}

/**
 * Stores the project from a page of its own, so that nothing of it is left in
 * the process that is measured. Returns the size of one decoded track.
 */
async function seed(context) {
  const page = await context.newPage();
  await page.goto('/');
  const bytes = await page.evaluate(storeProject, {
    projectId: PROJECT_ID,
    trackCount: TRACK_COUNT,
    seconds: SECONDS,
  });
  await page.close();
  return bytes;
}

/** Makes the project one that has nothing left to analyse. */
async function fillGaps(context) {
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(storeMissingResults, PROJECT_ID);
  await page.close();
}

/** Runs in the page. */
async function storeMissingResults(projectId) {
  const finished = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const database = await finished(indexedDB.open('mawimbi'));
  const transaction = database.transaction(
    ['projects', 'melodies'],
    'readwrite',
  );
  const projects = transaction.objectStore('projects');
  const melodies = transaction.objectStore('melodies');
  const project = await finished(projects.get(projectId));
  for (const track of project.tracks) {
    track.instrument ??= 'keyboard';
    const { trackId } = track;
    if (await finished(melodies.count(trackId))) continue;
    melodies.put({ trackId, notes: [], timeResolution: 0.0116 });
  }
  projects.put(project);
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

/** Runs in the page. */
async function storeProject({ projectId, trackCount, seconds }) {
  const { sampleRate } = new OfflineAudioContext(1, 1, 44100);
  const channels = 2;
  const length = seconds * sampleRate;
  const file = createSong();

  const database = await openWhenCreated();
  for (let index = 0; index < trackCount; index++) {
    await store('audioData', { trackId: `track-${index}`, data: file });
  }
  await store('projects', {
    id: projectId,
    title: 'Memory',
    tracks: Array.from({ length: trackCount }, (_, index) => ({
      trackId: `track-${index}`,
      index,
      color: { r: 77, g: 238, b: 234 },
      fileName: `track ${index}.wav`,
      startTime: 0,
      volume: 100,
    })),
    nextColorId: 0,
    nextIndex: trackCount,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  database.close();
  return length * channels * Float32Array.BYTES_PER_ELEMENT;

  /** The app creates its stores; this only waits for them. */
  async function openWhenCreated() {
    for (;;) {
      const known = await indexedDB.databases();
      if (known.some(({ name }) => name === 'mawimbi')) {
        return await finished(indexedDB.open('mawimbi'));
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  function store(name, row) {
    const transaction = database.transaction(name, 'readwrite');
    return finished(transaction.objectStore(name).put(row));
  }

  function finished(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /** A melody with a beat, as a 16-bit WAV file. */
  function createSong() {
    const melody = [220, 262, 330, 392, 440, 330, 294, 247];
    const noteSeconds = 0.5;
    const samples = new Int16Array(length * channels);
    for (let i = 0; i < length; i++) {
      const time = i / sampleRate;
      const note = melody[Math.floor(time / noteSeconds) % melody.length];
      const sinceNote = time % noteSeconds;
      const click = (Math.random() - 0.5) * Math.exp(-sinceNote * 80);
      const tone = Math.sin(2 * Math.PI * note * time) * Math.exp(-sinceNote);
      const value = 0.4 * tone + 0.5 * click;
      samples[i * channels] = value * 32767;
      samples[i * channels + 1] = value * 0.8 * 32767;
    }
    const header = new DataView(new ArrayBuffer(44));
    const bytesPerFrame = channels * 2;
    const write = (offset, text) =>
      [...text].forEach((c, i) => header.setUint8(offset + i, c.charCodeAt(0)));
    write(0, 'RIFF');
    header.setUint32(4, 36 + samples.byteLength, true);
    write(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, channels, true);
    header.setUint32(24, sampleRate, true);
    header.setUint32(28, sampleRate * bytesPerFrame, true);
    header.setUint16(32, bytesPerFrame, true);
    header.setUint16(34, 16, true);
    write(36, 'data');
    header.setUint32(40, samples.byteLength, true);
    const file = new Uint8Array(44 + samples.byteLength);
    file.set(new Uint8Array(header.buffer));
    file.set(new Uint8Array(samples.buffer), 44);
    return file.buffer;
  }
}

/** Runs in the page. How many tracks have been analysed, by kind. */
async function readProgress({ projectId, stores }) {
  const finished = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const database = await finished(indexedDB.open('mawimbi'));
  const progress = {};
  for (const name of stores) {
    const store = database.transaction(name).objectStore(name);
    progress[name] = await finished(store.count());
  }
  const projects = database.transaction('projects').objectStore('projects');
  const { tracks } = await finished(projects.get(projectId));
  progress.instruments = tracks.filter(({ instrument }) => instrument).length;
  database.close();
  return progress;
}
