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
