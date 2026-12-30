import {
  expect,
  test,
  uploadAudioFile,
  SHORT_AUDIO,
  LONG_AUDIO,
} from './fixtures';
import { expectTracks } from './helpers/stringMode';

// Time to wait after the mixer opens so its 300 ms slide-in transition has
// fully settled before @dnd-kit measures droppable rects.
const MIXER_ANIMATION_MS = 350;

/**
 * Drags an element's centre to another element's centre using mouse events.
 */
async function mouseDragTo(
  page: import('@playwright/test').Page,
  source: import('@playwright/test').Locator,
  target: import('@playwright/test').Locator,
) {
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) throw new Error('Element not visible');

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // Move a tiny bit first to activate the PointerSensor
  await page.mouse.move(startX, startY + 5);
  // Then move to the target in steps to trigger collision detection
  await page.mouse.move(endX, endY, { steps: 10 });
  await page.mouse.up();
}

const FRAME_MS = 16;

/**
 * Drags an element's centre to another element's centre using CDP touch
 * events, which generate pointer events with pointerType "touch" — the same
 * path a real finger follows on a touchscreen device.
 */
async function touchDragTo(
  page: import('@playwright/test').Page,
  source: import('@playwright/test').Locator,
  target: import('@playwright/test').Locator,
) {
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) throw new Error('Element not visible');

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  const cdp = await page.context().newCDPSession(page);

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: startX, y: startY }],
  });
  await page.waitForTimeout(FRAME_MS);

  // Small initial move to activate the PointerSensor
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: startX, y: startY + 5 }],
  });
  await page.waitForTimeout(FRAME_MS);

  // Move to the target in steps to trigger collision detection
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const x = startX + (endX - startX) * (i / steps);
    const y = startY + (endY - startY) * (i / steps);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y }],
    });
    await page.waitForTimeout(FRAME_MS);
  }

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });

  await cdp.detach();
}

test.describe('Mixer channel reordering', () => {
  test.beforeEach(async ({ page }) => {
    // Pin Math.random so track colours are deterministic across runs.
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
    await page.goto('/project/test-id');

    // Upload two tracks
    await uploadAudioFile(page, SHORT_AUDIO);
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page, 2);

    // Open the mixer and wait for the 300 ms slide-in animation to finish so
    // @dnd-kit can measure accurate droppable rects.
    await page.getByTitle('Mixer').click();
    await expect(page.locator('.channel')).toHaveCount(2);
    await page.waitForTimeout(MIXER_ANIMATION_MS);
  });

  test('mouse-dragging a channel reorders tracks in the mixer', async ({
    page,
  }) => {
    const channels = page.locator('.channel');
    const colorBefore = await channels
      .first()
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--track'));

    // Drag the top channel's handle down to the bottom channel's handle.
    const handles = page.locator('.channel__move');
    await mouseDragTo(page, handles.first(), handles.last());

    // After dragging, the first channel should now have the other colour.
    await expect(async () => {
      const colorAfter = await channels
        .first()
        .evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue('--track'),
        );
      expect(colorAfter).not.toBe(colorBefore);
    }).toPass({ timeout: 2000 });
  });

  test('a channel can be moved with the arrow keys', async ({ page }) => {
    const channels = page.locator('.channel');
    const getColor = () =>
      channels
        .first()
        .evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue('--track'),
        );
    const before = await getColor();

    await page.locator('.channel__move').first().focus();
    await page.keyboard.press('Enter');
    // Its neighbour moves up once the first one is over it.
    await expect(async () => {
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('.mixer__channel').last()).toHaveAttribute(
        'style',
        /translate3d\(0px, -\d/,
        { timeout: 200 },
      );
    }).toPass({ timeout: 3000 });
    await page.keyboard.press('Enter');
    await expect.poll(getColor).not.toBe(before);
  });
});

test.describe('Mixer channel reordering – touch', () => {
  test.use({ hasTouch: true });

  test('touch-dragging a channel reorders tracks in the mixer', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
    await page.goto('/project/test-id');

    // Dismiss the fullscreen overlay shown on touch-capable devices
    await page.getByText('Dismiss').click();

    await uploadAudioFile(page, SHORT_AUDIO);
    await uploadAudioFile(page, LONG_AUDIO);
    await expectTracks(page, 2);

    await page.getByTitle('Mixer').click();
    await expect(page.locator('.channel')).toHaveCount(2);
    await page.waitForTimeout(MIXER_ANIMATION_MS);

    // Verify touch-action CSS is applied to the drag handle
    const handle = page.locator('.channel__move').first();
    const touchAction = await handle.evaluate(
      (el) => getComputedStyle(el).touchAction,
    );
    expect(touchAction).toBe('none');

    const channels = page.locator('.channel');
    const colorBefore = await channels
      .first()
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--track'));

    // Touch-drag the top channel's handle down to the bottom channel's handle
    const handles = page.locator('.channel__move');
    await touchDragTo(page, handles.first(), handles.last());

    // After dragging, the first channel should now have the other colour.
    await expect(async () => {
      const colorAfter = await channels
        .first()
        .evaluate((el) =>
          (el as HTMLElement).style.getPropertyValue('--track'),
        );
      expect(colorAfter).not.toBe(colorBefore);
    }).toPass({ timeout: 2000 });
  });
});
