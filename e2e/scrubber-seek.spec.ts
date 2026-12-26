import {
  expect,
  test,
  uploadAudioFile,
  LONG_AUDIO_10S,
} from './fixtures';

/**
 * Scrolls the timeline vertically using a mouse wheel event.
 * This simulates real user scrolling and triggers the wheel event handler.
 */
async function wheelScrollTimeline(
  page: import('@playwright/test').Page,
  deltaY: number,
) {
  // Hover the phantom scroller — it's an untransformed rectangle that
  // captures all scroll interactions and forwards them to the tilt container.
  const phantom = page.locator('.scrubber__phantom');
  await phantom.hover();
  await page.mouse.wheel(0, deltaY);
}

test.describe('Drag and scroll timeline to seek while playing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/project/test-id?runway');
    await uploadAudioFile(page, LONG_AUDIO_10S);
    await expect(page.locator('.timeline__track')).toBeVisible();
  });

  test('scrolling during playback pauses, resumes, and updates scroll position', async ({
    page,
  }) => {
    const phantom = page.locator('.scrubber__phantom');
    const initialScrollTop = await phantom.evaluate((el) => el.scrollTop);

    // Start playback
    await page.getByTitle('Play').click();
    await expect(page.getByTitle('Pause')).toBeVisible();
    await page.waitForTimeout(300);

    // Scroll while playing → pauses
    await wheelScrollTimeline(page, 400);
    await expect(page.getByTitle('Play')).toBeVisible();

    // Wait for debounce → resumes
    await page.waitForTimeout(400);
    await expect(page.getByTitle('Pause')).toBeVisible();

    // Verify scroll position changed (inverted scroll: playback decreases scrollTop)
    await page.getByTitle('Pause').click();
    await page.waitForTimeout(100);
    const scrollTop = await phantom.evaluate((el) => el.scrollTop);
    expect(scrollTop).not.toBe(initialScrollTop);
  });

  test('scrolling the timeline while paused does not auto-resume', async ({
    page,
  }) => {
    const phantom = page.locator('.scrubber__phantom');

    await expect(page.getByTitle('Play')).toBeVisible();

    await phantom.evaluate((el) => {
      el.scrollTop = 400;
    });
    await page.waitForTimeout(400);

    // Should still be paused
    await expect(page.getByTitle('Play')).toBeVisible();
  });
});
