// What the app hears in a recording: its own code in a real browser, because
// the note model needs WebGL.

import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import type {} from './pageScript';
import { type RhythmData } from '../../src/features/rhythm/RhythmAnalyser';
import { type MelodyData } from '../../src/features/transcription/MelodyExtractor';

export type Heard = { melody: MelodyData; rhythm: RhythmData };

const ROOT = path.resolve(import.meta.dirname, '../..');
const PARALLEL_BROWSERS = 4;

export async function hearRecordings(files: string[]): Promise<Heard[]> {
  const server = await createServer({
    root: ROOT,
    logLevel: 'error',
    // A file that is changed meanwhile must not reload the pages.
    server: { hmr: false, watch: null },
  });
  await server.listen();
  const url = server.resolvedUrls!.local[0];
  try {
    const heard: Heard[] = [];
    const waiting = [...files.entries()];
    const hearNext = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [index, file] = next;
        heard[index] = await hearRecording(url, file);
        console.log(`Heard ${file}`);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_BROWSERS }, hearNext));
    return heard;
  } finally {
    await server.close();
  }
}

/**
 * In a browser of its own. Pages of one browser would wait for each other,
 * and the model does not give its graphics memory back.
 */
async function hearRecording(url: string, file: string): Promise<Heard> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url);
    await page.addScriptTag({
      type: 'module',
      url: '/evals/notes/pageScript.ts',
    });
    return await page.evaluate(
      (path) => window.hearRecording(path),
      `/${file.split('/').map(encodeURIComponent).join('/')}`,
    );
  } finally {
    await browser.close();
  }
}
