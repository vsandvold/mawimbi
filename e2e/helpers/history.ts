import type { Page } from '@playwright/test';

/** Undo is in every panel, and they all share one history. */
export const undo = (page: Page) => clickInPanel(page, 'Undo');
export const redo = (page: Page) => clickInPanel(page, 'Redo');

/** In the open panel, or in one that is opened for it. */
async function clickInPanel(page: Page, title: string): Promise<void> {
  const panel = page.locator('.bottom-sheet');
  const isOpen = await panel.isVisible();
  // The only panel that a project without tracks has.
  if (!isOpen) await page.getByTitle('Recording', { exact: true }).click();
  await panel.getByTitle(title).click();
  if (isOpen) return;
  await panel.getByTitle('Close').click();
  await panel.waitFor({ state: 'detached' });
}
