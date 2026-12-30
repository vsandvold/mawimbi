import type { Page } from '@playwright/test';
import type { TranscriptionSegment } from '../src/features/transcription/types';
import { expect, makeWavFixture, test } from './fixtures';
import { seedProject } from './helpers/seedProject';
import { expectTracks } from './helpers/stringMode';

const SECONDS = 12;
const file = makeWavFixture([
  { kind: 'tone', seconds: SECONDS, frequencyHz: 300 },
]);
const MODEL_REQUEST = /huggingface\.co\/.*whisper/;

const line = (text: string, start: number): TranscriptionSegment => ({
  text,
  start,
  end: start + 1.5,
  words: [{ text, start, end: start + 1.5 }],
});

async function seed(page: Page, instruments: ('vocals' | 'guitar')[]) {
  await seedProject(page, {
    id: 'song',
    title: 'Song',
    tracks: instruments.map((instrument, i) => ({
      file,
      duration: SECONDS,
      fileName: `${instrument} ${i}.wav`,
      instrument,
    })),
  });
}

async function openSong(page: Page, trackCount: number) {
  await page.goto('/project/song');
  await expectTracks(page, trackCount);
}

test('lyrics are looked for without a tap, in vocal tracks only', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (MODEL_REQUEST.test(request.url())) requests.push(request.url());
  });
  await seed(page, ['guitar']);
  await openSong(page, 1);
  await page.getByTitle('Lyrics').click();
  await expect(page.getByText('No vocal tracks detected')).toBeVisible();
  expect(requests).toEqual([]);

  // As when the instrument of a new track has been found.
  await page.evaluate(() =>
    window.__mawimbi!.project!.edit([
      ['CHOOSE_INSTRUMENT', { trackId: 'track-0', instrument: 'vocals' }],
    ]),
  );
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  // The model is blocked here.
  await expect(page.getByText('Transcription failed')).toBeVisible();
  const before = requests.length;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect.poll(() => requests.length).toBeGreaterThan(before);
});

test('stored lyrics of several tracks take turns, without the model', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (MODEL_REQUEST.test(request.url())) requests.push(request.url());
  });
  await seed(page, ['vocals', 'vocals']);
  const lyrics = [
    [line('one', 1), line('three', 5)],
    [line('two', 3), line('four', 9)],
  ];
  await page.evaluate(async (lyrics) => {
    const path = '/src/features/storage/ProjectStorageService.ts';
    const storage: typeof import('../src/features/storage/ProjectStorageService') =
      await import(/* @vite-ignore */ path);
    for (const [i, segments] of lyrics.entries())
      await storage.saveTranscription({
        trackId: `track-${i}`,
        language: 'en',
        segments,
      });
  }, lyrics);
  await openSong(page, 2);
  await page.getByTitle('Lyrics').click();
  const lines = page.locator('.lyrics-bottom-sheet__line');
  await expect(lines).toHaveText(['one', 'two', 'three', 'four']);
  await expect(lines.getByRole('img')).toHaveCount(4);
  await expect(lines.nth(1).getByRole('img')).toHaveAccessibleName(
    'vocals 1.wav',
  );

  // The line that begins comes into view.
  await expect(lines.last()).not.toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.__mawimbi!.playback.seekTo(9.5));
  await expect(lines.last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.lyrics-bottom-sheet__word--active')).toHaveText(
    'four',
  );
  expect(requests).toEqual([]);
});
