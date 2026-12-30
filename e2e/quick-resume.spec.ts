import {
  expect,
  makeWavFixture,
  test,
  uploadAudioFile,
  type WavSegment,
} from './fixtures';
import {
  openFreshPage,
  openProjectFile,
  saveProjectFile,
} from './helpers/projectFile';
import { seedProject } from './helpers/seedProject';
import { expectTracks } from './helpers/stringMode';
import { catchWavDownload } from './helpers/wavFile';
import { getLevelAt } from './helpers/measureSound';
import type { Page } from '@playwright/test';

/** What was worked out once is not worked out again when a project opens. */

const A_HZ = 440;
const SEMITONES = 3;
const HIGHER_HZ = A_HZ * 2 ** (SEMITONES / 12);
const PART_SEMITONES = -4;
const PART_HZ = A_HZ * 2 ** ((SEMITONES + PART_SEMITONES) / 12);
const ANALYSIS_TIMEOUT_MS = 60_000;

const melody = () =>
  makeWavFixture(
    [0, 4, 7, 12].flatMap((semitones): WavSegment[] => [
      {
        kind: 'tone',
        seconds: 0.4,
        frequencyHz: A_HZ * 2 ** (semitones / 12),
      },
      { kind: 'silence', seconds: 0.2 },
    ]),
  );
const steady = () =>
  makeWavFixture([{ kind: 'tone', seconds: 4, frequencyHz: A_HZ }]);

/** What was found out about each track, `null` until all of it is there. */
const getFindings = (page: Page) =>
  page.evaluate(() => {
    const { project, trackAnalysis } = window.__mawimbi!;
    const tracks = project?.getState().tracks ?? [];
    const found = tracks.map(({ trackId }) => trackAnalysis.get(trackId));
    const isComplete =
      found.length > 0 && found.every((one) => one?.melody && one.rhythm);
    return isComplete
      ? // Text, because a missing pitch is NaN.
        JSON.stringify(
          found.map((one) => [one!.percepts, one!.melody, one!.rhythm]),
          (_, value) =>
            value instanceof Float32Array ? Array.from(value, String) : value,
        )
      : null;
  });

/** The work that the page does from now on, by what it says and starts. */
function watchWork(page: Page): string[] {
  const work: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (/\] Analys(ing|ed) /.test(text)) work.push(text);
  });
  page.on('worker', (worker) => {
    if (worker.url().includes('pitch.worker')) work.push('pitch');
  });
  return work;
}

test('a project file brings what was found out about its tracks', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await page.goto('/project/found');
  await uploadAudioFile(page, melody());
  await expectTracks(page, 1);
  await expect
    .poll(() => getFindings(page), { timeout: ANALYSIS_TIMEOUT_MS })
    .not.toBeNull();
  const before = await getFindings(page);
  const file = await saveProjectFile(page);

  const other = await openFreshPage(browser);
  const work = watchWork(other);
  // Not with `toBe`, which would print pages of numbers.
  const expectFindings = () =>
    expect.poll(async () => (await getFindings(other)) === before).toBe(true);
  await openProjectFile(other, file);
  await expectTracks(other, 1);
  await expectFindings();
  // Stored as well, so the next time is no different.
  await other.reload();
  await expectFindings();
  expect(work).toEqual([]);
  await other.context().close();
});

test('a track and a part at another pitch are not rendered again', async ({
  page,
}) => {
  await seedProject(page, {
    id: 'shifted',
    title: 'Shifted',
    tracks: [
      {
        file: steady(),
        duration: 4,
        pitchSemitones: SEMITONES,
        clips: [
          { id: 'a', start: 0, offset: 0, length: 2 },
          {
            id: 'b',
            start: 2,
            offset: 2,
            length: 2,
            semitones: PART_SEMITONES,
          },
        ],
      },
    ],
  });
  const exportLevels = async () => {
    const { wav } = await catchWavDownload(page, () =>
      page.evaluate(() => window.__mawimbi!.project!.exportMix()),
    );
    const levelAt = (hz: number, from: number) =>
      getLevelAt(
        wav.channels[0].subarray(
          from * wav.sampleRate,
          (from + 0.5) * wav.sampleRate,
        ),
        wav.sampleRate,
        hz,
      );
    return [levelAt(HIGHER_HZ, 1), levelAt(PART_HZ, 3)];
  };
  const work = watchWork(page);
  await page.goto('/project/shifted');
  await expectTracks(page, 1);
  const rendered = await exportLevels();
  expect(Math.min(...rendered)).toBeGreaterThan(0.01);
  expect(work).toContain('pitch');
  await expect.poll(() => countRenders(page)).toBe(2);

  work.length = 0;
  await page.reload();
  await expectTracks(page, 1);
  const kept = await exportLevels();
  expect(work).not.toContain('pitch');
  kept.forEach((level, i) => expect(level).toBeCloseTo(rendered[i], 4));

  // Nothing is left of a project that is deleted.
  await page.goto('/');
  await page.getByTitle('Delete project').click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect.poll(() => countRenders(page)).toBe(0);
});

function countRenders(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open('mawimbi-renders');
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    const count = await new Promise<number>((resolve, reject) => {
      const counting = db.transaction('renders').objectStore('renders').count();
      counting.onsuccess = () => resolve(counting.result);
      counting.onerror = () => reject(counting.error);
    });
    db.close();
    return count;
  });
}
