import {
  dismissFullscreenOverlay,
  expect,
  LONG_AUDIO,
  test,
  uploadAudioFile,
} from './fixtures';
import { expectTracks } from './helpers/stringMode';

const HEADER_PX = 56;
/** The button in the toolbar, and the name of the panel. */
const PANELS = [
  ['Show mixer', 'Mixer'],
  ['Show lyrics', 'Lyrics'],
  ['Edit notes', 'Edit'],
  ['Show effects', 'Effects'],
  ['Ask for a change', 'Ask for a change'],
  ['Show recording', 'Recording'],
];

for (const { size, content } of [
  { size: { width: 360, height: 640 }, content: 280 },
  { size: { width: 740, height: 360 }, content: 160 },
])
  test(`all panels have the same header and height at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    const panel = page.locator('.bottom-sheet');
    const header = panel.locator('.bottom-sheet__header');
    for (const [button, name] of PANELS) {
      await page.getByTitle(button).click();
      await expect(header.getByRole('heading')).toHaveText(name);
      await expect(header).toHaveText(name);
      await expect(header.getByRole('button')).toHaveCount(3);
      await expect
        .poll(async () => (await panel.boundingBox())!.height)
        .toBe(HEADER_PX + content);
      await header.getByTitle('Close').click();
      await expect(panel).toHaveCount(0);
    }
  });

for (const [width, height] of [
  [740, 360],
  [932, 430],
  [800, 500],
])
  test(`the buttons for the tracks are clear of the song strip at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
    await page.getByTitle('Show effects').click();
    const parts = ['Track above', 'Track below'].map((title) =>
      page.getByTitle(title),
    );
    parts.push(page.locator('.track-switcher__icon'));
    const others = ['.overview-strip', '.floating-toolbar'].map((selector) =>
      page.locator(selector),
    );
    await expect(async () => {
      for (const part of parts) {
        const box = (await part.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        for (const other of others) {
          expect(isOverlapping(box, (await other.boundingBox())!)).toBe(false);
        }
      }
    }).toPass({ timeout: 5_000 });
  });

type Box = { x: number; y: number; width: number; height: number };

function isOverlapping(a: Box, b: Box): boolean {
  const isBeside = a.x + a.width <= b.x || b.x + b.width <= a.x;
  const isAboveOrBelow = a.y + a.height <= b.y || b.y + b.height <= a.y;
  return !isBeside && !isAboveOrBelow;
}
