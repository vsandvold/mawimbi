// Finds the lyrics of the given recordings with the real model, in the
// production build, each as a vocal track of one project. No test does, because
// the model is 77 MB. Run after `npm run build`:
//   node scripts/check-lyrics.mjs vocals.mp3 choir.wav [--picture lyrics.png]
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const TIMEOUT_MS = 15 * 60_000;
const COLORS = [
  { r: 77, g: 238, b: 234 },
  { r: 240, g: 0, b: 255 },
  { r: 255, g: 231, b: 0 },
];

const { positionals: files, values } = parseArgs({
  allowPositionals: true,
  options: { picture: { type: 'string' } },
});
if (files.length === 0) throw new Error('Name at least one recording.');

const server = await preview({ preview: { port: 0, open: false } });
const proxy = process.env.HTTPS_PROXY && {
  server: process.env.HTTPS_PROXY,
  bypass: 'localhost,127.0.0.1',
};
const browser = await chromium.launch({ proxy: proxy || undefined });
try {
  const page = await browser.newPage({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
  });
  page.on('console', (message) => {
    if (/\[transcription\]/.test(message.text())) console.log(message.text());
  });
  await page.route('**/models/**/*.onnx', (route) =>
    route.fulfill({ status: 200, body: '' }),
  );
  const home = server.resolvedUrls.local[0];
  await page.goto(home);
  // The first visit makes the database.
  await page.goto(new URL('/project/first', home).href);
  await page.locator('.toolbar-sheet').waitFor();
  for (const [index, file] of files.entries())
    await page.evaluate(seedAudio, {
      trackId: `track-${index}`,
      base64: readFileSync(file).toString('base64'),
    });
  const tracks = files.map((file, index) => ({
    trackId: `track-${index}`,
    index,
    fileName: basename(file),
    color: COLORS[index % COLORS.length],
    startTime: 0,
    volume: 100,
    instrument: 'vocals',
  }));
  await page.evaluate(seedProject, tracks);

  const start = performance.now();
  await page.goto(new URL('/project/check', home).href);
  await page.getByTitle('Lyrics').click();
  await page.locator('.lyrics-bottom-sheet__spinner').first().waitFor();
  await page.waitForFunction(
    () => !document.querySelector('.lyrics-bottom-sheet__spinner'),
    null,
    { timeout: TIMEOUT_MS },
  );
  console.log(`Took ${Math.round((performance.now() - start) / 1000)} s\n`);
  for (const line of await page.evaluate(readLines)) console.log(line);
  if (values.picture) await page.screenshot({ path: values.picture });
} finally {
  await browser.close();
  await server.close();
}

/** Runs in the page, as do those below. */
async function seedAudio({ trackId, base64 }) {
  const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;
  await new Promise((resolve, reject) => {
    const opening = indexedDB.open('mawimbi');
    opening.onerror = reject;
    opening.onsuccess = () => {
      const tx = opening.result.transaction('audioData', 'readwrite');
      tx.objectStore('audioData').put({ trackId, data });
      tx.oncomplete = resolve;
      tx.onerror = reject;
    };
  });
}

async function seedProject(tracks) {
  const now = Date.now();
  await new Promise((resolve, reject) => {
    const opening = indexedDB.open('mawimbi');
    opening.onerror = reject;
    opening.onsuccess = () => {
      const tx = opening.result.transaction('projects', 'readwrite');
      tx.objectStore('projects').put({
        id: 'check',
        title: 'Lyrics',
        tracks,
        nextColorId: 0,
        nextIndex: tracks.length,
        createdAt: now,
        updatedAt: now,
      });
      tx.oncomplete = resolve;
      tx.onerror = reject;
    };
  });
}

function readLines() {
  const texts = (selector) =>
    [...document.querySelectorAll(selector)].map((element) => {
      const voice = element.querySelector('[role="img"]')?.ariaLabel;
      return `${voice ? `${voice}: ` : ''}${element.textContent}`;
    });
  return [
    ...texts('.lyrics-bottom-sheet__voice'),
    '',
    ...texts('.lyrics-bottom-sheet__line'),
  ];
}
