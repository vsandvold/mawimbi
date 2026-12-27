/** Saves and opens project files as a user does. */
import type { Browser, Page } from '@playwright/test';
import { expect } from '../fixtures';

/** The path of the saved file. */
export async function saveProjectFile(page: Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'Save project file' }).click();
    })(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.mawimbi$/);
  return download.path();
}

/** Leaves the page at home, with a message about how it went. */
export async function chooseProjectFile(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await page.goto('/');
  const input = page.locator('.home__header-actions input[type="file"]');
  await input.waitFor({ state: 'attached' });
  await input.setInputFiles(file);
}

export async function openProjectFile(page: Page, file: string) {
  await chooseProjectFile(page, file);
  await expect(page).toHaveURL(/\/project\/[0-9a-f-]{36}$/);
}

/** A page of a browser that has never seen Mawimbi. */
export async function openFreshPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  // As in `fixtures.ts`, which only knows the page of the test.
  await page.route('**/models/**/*.onnx', (route) =>
    route.fulfill({ status: 200, body: '' }),
  );
  return page;
}

/** How many rows each store has, and the titles of the projects. */
export function readStores(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open('mawimbi');
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    const get = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const stores = db.transaction(['projects', 'audioData']);
    const projects = await get(stores.objectStore('projects').getAll());
    const audio = await get(stores.objectStore('audioData').getAllKeys());
    db.close();
    return { titles: projects.map(({ title }) => title).sort(), audio };
  });
}
