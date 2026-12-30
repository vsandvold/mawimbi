/** Every page and panel can be read in both themes, whatever the phone is set to. */
import type { Page } from '@playwright/test';
import {
  dismissFullscreenOverlay,
  expect,
  makeWavFixture,
  test,
} from './fixtures';
import { findLowContrast } from './helpers/contrast';
import { seedProject } from './helpers/seedProject';
import {
  expectTracks,
  passFrames,
  seekAndDraw,
  waitForRibbons,
} from './helpers/stringMode';
import { perceptsOf } from './helpers/percepts';
import { seedSong } from './helpers/seedSong';

type Theme = 'light' | 'dark';
const THEMES: Theme[] = ['light', 'dark'];
const OTHER = { light: 'dark', dark: 'light' } as const;

test.use({
  viewport: { width: 390, height: 780 },
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--enable-unsafe-swiftshader',
      '--no-sandbox',
    ],
  },
});

/** All colours that a track can have, loud and quiet. */
const COLORS = [
  { r: 77, g: 238, b: 234 },
  { r: 116, g: 238, b: 21 },
  { r: 255, g: 231, b: 0 },
  { r: 240, g: 0, b: 255 },
  { r: 0, g: 30, b: 255 },
];
const VOLUMES = [100, 75, 50, 20];
const PANELS = ['Lyrics', 'Edit', 'Effects', 'Recording', 'Ask for a change'];

const chooseTheme = (page: Page, theme: Theme) =>
  page.addInitScript(
    (theme) => localStorage.setItem('mawimbi-theme', theme),
    theme,
  );

// A colour is on its way for a moment.
const expectReadable = (page: Page, where: string) =>
  expect.poll(() => findLowContrast(page), { message: where }).toEqual([]);

const file = makeWavFixture([{ kind: 'tone', seconds: 4, frequencyHz: 220 }]);

/** A singer in each colour, all with the same words. */
async function openSingers(page: Page): Promise<void> {
  await seedProject(page, {
    id: 'singers',
    title: 'Singers',
    tracks: COLORS.map((color) => ({ file, color, instrument: 'vocals' })),
  });
  await page.evaluate(async (count) => {
    const path = '/src/features/storage/ProjectStorageService.ts';
    const storage: typeof import('../src/features/storage/ProjectStorageService') =
      await import(/* @vite-ignore */ path);
    const words = [
      { text: 'Hold', start: 0, end: 2 },
      { text: 'me', start: 2, end: 4 },
    ];
    for (let i = 0; i < count; i++)
      await storage.saveTranscription({
        trackId: `track-${i}`,
        segments: [{ text: 'Hold me', start: 0, end: 4, words }],
      });
  }, COLORS.length);
}

for (const theme of THEMES) {
  test(`pages can be read in the ${theme} theme`, async ({ page }) => {
    await chooseTheme(page, theme);
    // Colours that follow the phone and not the app would show.
    await page.emulateMedia({ colorScheme: OTHER[theme] });
    await openSingers(page);
    await page.goto('/');
    await expect(page.getByText('Singers')).toBeVisible();
    await expectReadable(page, 'home');
    await page.getByTitle('Delete project').click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expectReadable(page, 'dialog');
    await page.goto('/settings');
    await expect(page.getByRole('radiogroup')).toBeVisible();
    await expectReadable(page, 'settings');
    await page.goto('/project/new');
    await expect(page.locator('.toolbar-sheet')).toBeVisible();
    await dismissFullscreenOverlay(page);
    await expectReadable(page, 'empty project');
  });

  test(`panels can be read in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(60_000);
    await chooseTheme(page, theme);
    await page.emulateMedia({ colorScheme: OTHER[theme] });
    await openSingers(page);
    await page.goto('/project/singers');
    await expectTracks(page, COLORS.length);
    await dismissFullscreenOverlay(page);
    await expectReadable(page, 'project');
    for (const panel of PANELS) {
      await page.getByTitle(panel, { exact: true }).click();
      await expect(page.locator('.bottom-sheet')).toBeVisible();
      if (panel === 'Lyrics')
        await expect(
          page.locator('.lyrics-bottom-sheet__word--active'),
        ).toHaveCount(COLORS.length);
      await expectReadable(page, panel);
      await page.locator('.bottom-sheet').getByTitle('Close').click();
      await expect(page.locator('.bottom-sheet')).toHaveCount(0);
    }
    await page.evaluate(() => {
      console.warn('A warning');
      console.error('An error');
    });
    await page.getByTitle('More').click();
    await expectReadable(page, 'menu');
    await page.getByRole('menuitem', { name: 'Show logs' }).click();
    await expect(page.getByText('An error')).toBeVisible();
    await expectReadable(page, 'log');
  });

  test(`the mixer can be read on every colour in the ${theme} theme`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await chooseTheme(page, theme);
    const tracks = COLORS.flatMap((color) =>
      VOLUMES.map((volume) => ({
        file,
        color,
        volume,
        instrument: 'drums' as const,
      })),
    );
    await seedProject(page, { id: 'mixer', title: 'Mixer', tracks });
    await page.goto('/project/mixer');
    await expectTracks(page, tracks.length);
    await dismissFullscreenOverlay(page);
    await page.getByTitle('Mixer').click();
    await expect(page.locator('.channel')).toHaveCount(tracks.length);
    await expectReadable(page, 'mixer');
    await page.getByTitle('On').first().click();
    await expectReadable(page, 'solo');
    await page.getByTitle('Solo').click();
    await expectReadable(page, 'mute');
  });

  test(`the ${theme} theme is there from the first picture on`, async ({
    page,
  }) => {
    await chooseTheme(page, theme);
    // Without the app, only the page itself can have done it.
    await page.route('**/src/index.tsx', (route) => route.abort());
    await page.goto('/');
    expect(
      await page.evaluate(() =>
        document.documentElement.classList.contains('dark'),
      ),
    ).toBe(theme === 'dark');
  });
}

test('the count-in is above the panel, on a ground of its own', async ({
  page,
}) => {
  await chooseTheme(page, 'light');
  await seedProject(page, { id: 'take', title: 'Take', tracks: [{ file }] });
  await page.goto('/project/take');
  await expectTracks(page, 1);
  await dismissFullscreenOverlay(page);
  await page.getByTitle('Recording', { exact: true }).click();
  await page.getByTitle('Record', { exact: true }).click();
  const beat = page.locator('.count-in__beat');
  await expect(beat).toBeVisible();
  await expect(beat).toHaveCSS('color', 'rgb(255, 255, 255)');
  const overlay = (await page.locator('.count-in').boundingBox())!;
  const panel = (await page.locator('.bottom-sheet').boundingBox())!;
  expect(overlay.y + overlay.height).toBeLessThanOrEqual(panel.y + 1);
});

/** A mark that one sees at a glance, as a part of the strongest. */
const VISIBLE = 0.25;

/**
 * How far each pixel is from the ground, as the eye sees it (OKLab). 1 is the
 * strongest in the picture, because white leaves less room for it than black.
 */
async function readMarks(page: Page): Promise<number[]> {
  await passFrames(page, 3);
  return page.locator('.string-mode__canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const { width, height } = canvas;
    const copy = new OffscreenCanvas(width, height).getContext('2d')!;
    copy.drawImage(canvas, 0, 0);
    const { data } = copy.getImageData(0, 0, width, height);
    const linear = Array.from({ length: 256 }, (_, value) =>
      value <= 10
        ? value / 255 / 12.92
        : ((value / 255 + 0.055) / 1.055) ** 2.4,
    );
    const toLab = (r: number, g: number, b: number) => {
      const [x, y, z] = [linear[r], linear[g], linear[b]];
      const l = Math.cbrt(
        0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z,
      );
      const m = Math.cbrt(
        0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z,
      );
      const n = Math.cbrt(
        0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z,
      );
      return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * n,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * n,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * n,
      ];
    };
    const ground = data[0] > 127 ? toLab(252, 252, 251) : toLab(7, 8, 11);
    const marks: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      const lab = toLab(data[i], data[i + 1], data[i + 2]);
      marks.push(Math.hypot(...lab.map((part, k) => part - ground[k])));
    }
    const strongest = marks.reduce((a, b) => Math.max(a, b), 0);
    return marks.map((mark) => mark / strongest);
  });
}

function correlation(a: number[], b: number[]): number {
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const [middleA, middleB] = [mean(a), mean(b)];
  let both = 0;
  let squaresA = 0;
  let squaresB = 0;
  a.forEach((value, i) => {
    both += (value - middleA) * (b[i] - middleB);
    squaresA += (value - middleA) ** 2;
    squaresB += (b[i] - middleB) ** 2;
  });
  return both / Math.sqrt(squaresA * squaresB);
}

test('the picture is the same in both themes, and follows the phone', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('mawimbi-theme', 'system'),
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await seedSong(page, 'song', [
    {
      percepts: perceptsOf(12, (time) => ({
        midi: 60 + 6 * Math.sin(3 * time),
        sharpness: 0.3,
      })),
    },
    {
      percepts: perceptsOf(12, (time) => ({
        midi: time % 2 < 1 ? 74 : 79,
        sharpness: 0.7,
      })),
    },
  ]);
  await page.goto('/project/song');
  await waitForRibbons(page, 2);

  for (const time of [2.1, 5.05, 8.7]) {
    await page.emulateMedia({ colorScheme: 'dark' });
    await seekAndDraw(page, time);
    await expect(page.locator('.string-mode')).toHaveCSS(
      'background-color',
      'rgb(7, 8, 11)',
    );
    const dark = await readMarks(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('.string-mode')).toHaveCSS(
      'background-color',
      'rgb(252, 252, 251)',
    );
    const paper = await readMarks(page);

    expect(paper.length).toBe(dark.length);
    expect(correlation(dark, paper)).toBeGreaterThan(0.97);
    const seen = (marks: number[]) =>
      marks.filter((mark) => mark > VISIBLE).length;
    expect(seen(dark)).toBeGreaterThan(1000);
    expect(seen(paper) / seen(dark)).toBeGreaterThan(0.85);
    expect(seen(paper) / seen(dark)).toBeLessThan(1.15);
  }
});
