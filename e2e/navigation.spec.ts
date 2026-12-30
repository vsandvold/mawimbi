import { expect, test } from './fixtures';

test.describe('Navigation', () => {
  test('shows a 404 message for unknown routes', async ({ page }) => {
    await page.goto('/unknown-route');
    await expect(page.getByText('/unknown-route')).toBeVisible();
  });

  test('routes resolve to correct pages', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Mawimbi' })).toBeVisible();

    await page.goto('/project/test-id');
    await expect(page).toHaveURL('/project/test-id');
    await expect(
      page.getByText('Start recording, or upload some audio files'),
    ).toBeVisible();
  });

  test('the theme can be chosen with the arrow keys', async ({ page }) => {
    await page.goto('/settings');
    const dark = page.getByRole('radio', { name: 'Dark' });
    await expect(dark).toBeChecked();
    await dark.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });
});
