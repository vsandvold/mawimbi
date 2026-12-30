/**
 * The notes of a track as they are found in a real recording, and the user's
 * corrections of them (spec 013, goals N4 and N8). How well notes are found in
 * music is measured by `npm run eval:notes`.
 */
import type { Page } from '@playwright/test';
import type { NoteEvent } from '../src/features/notes/events';
import { expect, makeWavFixture, test, uploadAudioFile } from './fixtures';
import {
  getFirstTrackId,
  waitForBackgroundAnalysis,
} from './helpers/mawimbiBridge';
import {
  openFreshPage,
  openProjectFile,
  saveProjectFile,
} from './helpers/projectFile';
import { redo, undo } from './helpers/history';

const TIMEOUT_MS = 120_000;
const MELODY = [60, 64, 62, 67];
const NOTE_S = 0.5;
const PAUSE_S = 1;
const MAX_START_OFF_S = 0.05;

test('corrections survive undo, redo, reload and the project file', async ({
  page,
  browser,
}) => {
  test.setTimeout(TIMEOUT_MS);
  await page.goto('/project/notes-test');
  await uploadAudioFile(page, makeMelody());
  await waitForEvents(page);

  const found = await getEvents(page);
  expect(found.map(({ pitches }) => pitches)).toEqual(MELODY.map((m) => [m]));
  const [first, second, third, fourth] = found.map(({ start }) => start);
  for (const [i, start] of [first, second].entries()) {
    expect(Math.abs(start - i * NOTE_S)).toBeLessThan(MAX_START_OFF_S);
  }
  expect(found.map(({ phrase }) => phrase)).toEqual([0, 0, 1, 1]);

  // Joins the second note to the first, and splits the third in two.
  const middle = third + NOTE_S / 2;
  const boundaries = { split: [middle], joined: [second] };
  const corrected = [first, third, middle, fourth];
  await page.evaluate((boundaries) => {
    const { edit, getState } = window.__mawimbi!.project!;
    const { trackId } = getState().tracks[0];
    edit([['SET_TRACK_BOUNDARIES', { trackId, boundaries }]]);
  }, boundaries);
  await expect.poll(() => getStarts(page)).toEqual(corrected);

  await undo(page);
  await expect.poll(() => getStarts(page)).toEqual(found.map((e) => e.start));
  await redo(page);
  await expect.poll(() => getStarts(page)).toEqual(corrected);

  await expect.poll(() => getStoredBoundaries(page)).toEqual(boundaries);
  await page.reload();
  await waitForEvents(page);
  expect(await getStarts(page)).toEqual(corrected);

  const file = await saveProjectFile(page);
  const fresh = await openFreshPage(browser);
  await openProjectFile(fresh, file);
  await waitForEvents(fresh);
  expect(await getStarts(fresh)).toEqual(corrected);
  await fresh.context().close();
});

/** Two notes that touch, a pause, and two more. */
function makeMelody(): string {
  const notes = MELODY.map((midi) => ({
    kind: 'note' as const,
    seconds: NOTE_S,
    midis: [midi],
  }));
  return makeWavFixture([
    ...notes.slice(0, 2),
    { kind: 'silence', seconds: PAUSE_S },
    ...notes.slice(2),
  ]);
}

async function waitForEvents(page: Page): Promise<void> {
  await waitForBackgroundAnalysis(page, await getFirstTrackId(page));
}

function getEvents(page: Page): Promise<NoteEvent[]> {
  return page.evaluate(async () => {
    const modulePath = '/src/features/notes/getEvents.ts';
    const { getEvents }: typeof import('../src/features/notes/getEvents') =
      await import(/* @vite-ignore */ modulePath);
    const { project, trackAnalysis } = window.__mawimbi!;
    const [track] = project!.getState().tracks;
    return getEvents(track, trackAnalysis.get(track.trackId))!;
  });
}

async function getStarts(page: Page): Promise<number[]> {
  return (await getEvents(page)).map(({ start }) => start);
}

function getStoredBoundaries(page: Page) {
  return page.evaluate(async () => {
    const modulePath = '/src/features/storage/ProjectStorageService.ts';
    const storage: typeof import('../src/features/storage/ProjectStorageService') =
      await import(/* @vite-ignore */ modulePath);
    const { id } = window.__mawimbi!.project!.getState();
    return (await storage.loadProject(id))?.tracks[0].boundaries;
  });
}
