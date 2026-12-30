import { expect, makeWavFixture, test, uploadAudioFile } from './fixtures';
import {
  ensureAudioContextRunning,
  installAudioContextSpy,
  recordAudio,
} from './helpers/recording';
import { getOutputLevel, listenToOutput } from './helpers/soundOutput';
import { expectTracks } from './helpers/stringMode';
import type { Page } from '@playwright/test';

/**
 * "Saved" means saved (spec 011, goals 9 and 10). The quota is the browser's
 * own, made small, so a full storage fails here as it does for a user.
 */

test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--enable-unsafe-swiftshader',
    ],
  },
  permissions: ['microphone'],
});

const TONE_HZ = 440;
const TONE_SECONDS = 20;
// Tones play at about 0.1 or more.
const AUDIBLE = 0.02;
// Room for the project record, not for the sound.
const SMALL_QUOTA_BYTES = 150_000;
// Not even for the project record.
const NO_QUOTA_BYTES = 1;
// Other messages close by themselves after four.
const LONGER_THAN_A_MESSAGE_MS = 6000;

type StorageWindow = Window & { __persistRequests: number };

const messages = (page: Page, type: string) =>
  page.locator(`[data-sonner-toast][data-type="${type}"]`);

const tone = () =>
  makeWavFixture([
    { kind: 'tone', seconds: TONE_SECONDS, frequencyHz: TONE_HZ },
  ]);

/**
 * Limits the storage first: the browser remembers for some seconds how much
 * room there was, and would let a later write through.
 */
async function openProjectWithLittleStorage(
  page: Page,
  baseURL: string,
  quotaSize = SMALL_QUOTA_BYTES,
) {
  const client = await page.context().newCDPSession(page);
  await client.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(baseURL).origin,
    quotaSize,
  });
  await page.goto('/project/full');
}

/** Headless Chromium always says no, and does not tell that it was asked. */
async function answerPersistRequests(page: Page, isGranted: boolean) {
  await page.addInitScript((granted) => {
    const counter = window as unknown as StorageWindow;
    counter.__persistRequests = 0;
    navigator.storage.persist = async () => {
      counter.__persistRequests++;
      return granted;
    };
    navigator.storage.persisted = async () => granted;
  }, isGranted);
}

const countPersistRequests = (page: Page) =>
  page.evaluate(() => (window as unknown as StorageWindow).__persistRequests);

test.describe('When storage is full', () => {
  test('an upload is not reported as saved, and still plays', async ({
    page,
    baseURL,
  }) => {
    await listenToOutput(page);
    await openProjectWithLittleStorage(page, baseURL!);

    await uploadAudioFile(page, tone());
    await expectTracks(page, 1);

    const warning = messages(page, 'warning');
    await expect(warning).toContainText('is not saved. Storage is full.');
    await expect(messages(page, 'success')).toHaveCount(0);
    await expect(messages(page, 'loading')).toHaveCount(0);

    // Until it is closed, the warning is over the button.
    await page.keyboard.press('Space');
    await expect
      .poll(() => getOutputLevel(page, TONE_HZ), { timeout: 10_000 })
      .toBeGreaterThan(AUDIBLE);

    await page.waitForTimeout(LONGER_THAN_A_MESSAGE_MS);
    await expect(warning).toBeVisible();
    await warning.getByRole('button', { name: 'Close' }).click();
    await expect(warning).toHaveCount(0);
  });

  test('the warning shows in full screen, and stays when leaving it', async ({
    page,
    baseURL,
  }) => {
    await openProjectWithLittleStorage(page, baseURL!);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByText('Enter Full Screen').click();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(true);

    await uploadAudioFile(page, tone());
    await expect(messages(page, 'warning')).toBeVisible();
    // Only what is inside the full screen element is shown.
    expect(
      await messages(page, 'warning').evaluate((message) =>
        Boolean(document.fullscreenElement?.contains(message)),
      ),
    ).toBe(true);

    await page.evaluate(() => document.exitFullscreen());
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(false);
    await expect(messages(page, 'warning')).toBeVisible();
  });

  test('a recording is not reported as saved', async ({ page, baseURL }) => {
    await installAudioContextSpy(page);
    await openProjectWithLittleStorage(page, baseURL!);
    await ensureAudioContextRunning(page);

    await recordAudio(page);

    await expect(messages(page, 'warning')).toContainText(
      'Recording is not saved. Storage is full.',
    );
    await expect(page.getByText('Recording stopped')).toHaveCount(0);
  });

  test('changes to the project are not lost without a word', async ({
    page,
    baseURL,
  }) => {
    await openProjectWithLittleStorage(page, baseURL!, NO_QUOTA_BYTES);

    await uploadAudioFile(page, tone());

    await expect(
      messages(page, 'warning').filter({
        hasText: 'Your changes are not saved. Storage is full.',
      }),
    ).toBeVisible();
  });
});

test.describe('Asking the browser to keep the data', () => {
  test('happens once, after the first upload is stored', async ({ page }) => {
    await answerPersistRequests(page, true);
    await page.goto('/project/keep');
    await expect(page.locator('.toolbar-sheet')).toBeVisible();
    expect(await countPersistRequests(page)).toBe(0);

    await uploadAudioFile(page, tone());
    await expect(messages(page, 'success')).toHaveCount(1);
    await expect.poll(() => countPersistRequests(page)).toBe(1);

    await uploadAudioFile(page, tone());
    await expectTracks(page, 2);
    await expect(messages(page, 'loading')).toHaveCount(0);
    expect(await countPersistRequests(page)).toBe(1);

    await page.getByRole('link', { name: 'Back' }).click();
    await expect(
      page.getByText('Your browser keeps these projects.'),
    ).toBeVisible();
    expect(await countPersistRequests(page)).toBe(1);
  });

  test('the home page says when the browser refused', async ({ page }) => {
    await answerPersistRequests(page, false);
    await page.goto('/project/keep');
    await expect(page.locator('.toolbar-sheet')).toBeVisible();
    await page.goto('/');

    await expect(
      page.getByText(
        "Your browser may delete these projects if you don't visit for a while.",
      ),
    ).toBeVisible();
    expect(await countPersistRequests(page)).toBe(0);
  });
});

test.describe('When storage cannot be opened', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      indexedDB.open = () => {
        throw new DOMException('blocked', 'UnknownError');
      };
    }),
  );

  test('the home page does not claim that there are no projects', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('alert')).toContainText(
      'That does not mean that they are gone.',
    );
    await expect(page.getByText('No projects yet')).toHaveCount(0);
  });

  test('a project says so, and leads back', async ({ page }) => {
    await page.goto('/project/blocked');

    await expect(page.getByRole('alert')).toContainText('could not be opened');
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page).toHaveURL('/');
  });
});

test('a project says that it is loading until its tracks are there', async ({
  page,
}) => {
  await page.goto('/project/loading');
  await uploadAudioFile(page, tone());
  await expectTracks(page);
  await expect(messages(page, 'success')).toBeVisible();
  await page.addInitScript(() => {
    const { decodeAudioData } = BaseAudioContext.prototype;
    const allowed = new Promise<void>((resolve) => {
      (window as unknown as { __decode: () => void }).__decode = resolve;
    });
    BaseAudioContext.prototype.decodeAudioData = async function (...args) {
      await allowed;
      return decodeAudioData.apply(this, args);
    };
  });

  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Loading 1 track');
  await expect(page.getByRole('link', { name: 'Back' })).toBeVisible();

  await page.evaluate(() =>
    (window as unknown as { __decode: () => void }).__decode(),
  );
  await expectTracks(page);
  await expect(page.getByText('Loading 1 track')).toHaveCount(0);
});
