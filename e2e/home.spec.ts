import { expect, test } from './fixtures';

test.describe('Home page', () => {
  test('displays title and Create Project button, navigates to project', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Mawimbi' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Create Project' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Create Project' }).click();
    await expect(page).toHaveURL(
      /\/project\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    );
  });

  for (const theme of ['Light', 'Dark'])
    test(`Create Project can be read in the ${theme.toLowerCase()} theme`, async ({
      page,
    }) => {
      await page.goto('/settings');
      await page.getByRole('button', { name: theme }).click();
      await page.goto('/');
      const button = page.getByRole('button', { name: 'Create Project' });
      // The text beside it has the same card behind it, and is meant to be read.
      const plain = page.getByRole('button', { name: 'Open project file' });
      const readColor = (element: Element) => getComputedStyle(element).color;
      await expect(button).toHaveCSS(
        'color',
        await plain.last().evaluate(readColor),
      );
    });
});
