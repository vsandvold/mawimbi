import {
  expect,
  test,
  uploadAudioFile,
  LONG_AUDIO_10S,
  swipeTimelineHorizontal,
  dismissFullscreenOverlay,
} from './fixtures';
import { expectTracks } from './helpers/stringMode';

test.describe('Swipe to scrub timeline during playback', () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.goto('/project/test-id');
    await uploadAudioFile(page, LONG_AUDIO_10S);
    await expectTracks(page);
    await dismissFullscreenOverlay(page);
  });

  test('swiping while paused does not auto-resume', async ({ page }) => {
    await expect(page.getByTitle('Play')).toBeVisible();

    await swipeTimelineHorizontal(page, 300);
    await page.waitForTimeout(400);

    // Should still be paused
    await expect(page.getByTitle('Play')).toBeVisible();
  });
});
