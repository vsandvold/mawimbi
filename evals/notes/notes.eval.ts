// Run with `npm run eval:notes`. See README.md in this folder.

import { expect, it } from 'vitest';
import {
  evaluate,
  findShortcomings,
  formatResults,
  makeWorse,
  type Limits,
} from './evaluate';
import { hearRecordings } from './hearRecordings';
import { readRecordings } from './recordings';

/** As agreed in spec 013, "Finding notes". */
const LIMITS: Limits = {
  vocals: { notes: 0.62, beginnings: 0.64 },
  solo: { notes: 0.84, beginnings: 0.89 },
  chords: { beginnings: 0.86 },
};
/** What was reached on these when the settings were chosen, rounded down. */
const DOWNLOADS_LIMITS: Limits = {
  vocals: { notes: 0.54, beginnings: 0.62 },
  solo: { notes: 0.89, beginnings: 0.91 },
  chords: { beginnings: 0.84 },
  bass: { notes: 0.7, beginnings: 0.84 },
  drums: { beginnings: 0.96 },
};

const isWorse = process.env.NOTES_EVAL_WORSE === '1';
const withDownloads = process.env.NOTES_EVAL_DOWNLOADS === '1';

it('finds notes as well as agreed', async () => {
  await check(readRecordings('recordings', 'opus'), LIMITS);
});

it.runIf(withDownloads)('does so on other recordings too', async () => {
  await check(readRecordings('downloads', 'wav'), DOWNLOADS_LIMITS);
});

async function check(
  recordings: ReturnType<typeof readRecordings>,
  limits: Limits,
): Promise<void> {
  expect(recordings.length, 'recordings').toBeGreaterThan(0);
  const heard = await hearRecordings(recordings.map(({ file }) => file));
  const results = evaluate(recordings, isWorse ? heard.map(makeWorse) : heard);
  console.log(formatResults(results));
  for (const { wrongUnits } of results) {
    for (const file of wrongUnits) console.log(`Wrong unit: ${file}`);
  }
  expect(findShortcomings(results, limits)).toEqual([]);
}
