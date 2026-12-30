/**
 * Spec 012, milestone 4: the chat sheet against a scripted server. What the
 * real model makes of a request is for the evaluation (`evals/agent`).
 */
import type { Page, Route } from '@playwright/test';
import { expect, makeWavFixture, test, type WavSegment } from './fixtures';
import {
  status,
  goToMix,
  exportSound,
  levelIn,
  openSheet as openEditSheet,
  select as selectPart,
} from './helpers/editSheet';
import { cut, getLevelAt } from './helpers/measureSound';
import { seedAnalysis } from './helpers/seedAnalysis';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevel,
  listenToOutput,
  recordOutput,
} from './helpers/soundOutput';
import { expectTracks, scrubTo } from './helpers/stringMode';

test.use({
  viewport: { width: 390, height: 844 },
  // No autoplay flag here: with it, Tone's unused first context runs as well,
  // and `recordOutput` would listen to that one.
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
  permissions: ['microphone'],
});

const PROJECT = { id: 'agent', title: 'Agent' };
const PROJECT_URL = `/project/${PROJECT.id}`;

const GUITAR_HZ = 440;
const VOCALS_HZ = 1000;
const SHIFTED_VOCALS_HZ = VOCALS_HZ * 2 ** (-2 / 12);
const PLUCK_S = 0.1;
/** Longer than the echoes at the amount used here. */
const BAR_S = 1.5;
const COUNT_IN_TIMEOUT_MS = 10_000;
const FILE_S = 30;

const AUDIBLE = 0.05;
const ABSENT = 0.002;
/** An echo is quieter than the pluck, and well above nothing. */
const ECHO_LEVEL = 0.004;
const WINDOW_S = 0.05;
const PITCH_TIMEOUT_MS = 30_000;
/** Two files of half a minute are decoded again. */
const RELOAD_TIMEOUT_MS = 20_000;

const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
const plucks = Array.from({ length: FILE_S / BAR_S }, (): WavSegment[] => [
  { kind: 'tone', seconds: PLUCK_S, frequencyHz: GUITAR_HZ },
  { kind: 'silence', seconds: BAR_S - PLUCK_S },
]).flat();

type Edit = Record<string, unknown>;
type Sent = { authorization: string | undefined; body: string };

/** Asks for `edits` once per request, and then replies. */
async function scriptServer(page: Page, edits: Edit[], reply: string) {
  const sent: Sent[] = [];
  await page.route('**/api/agent', async (route) => {
    const request = route.request();
    const body = request.postData()!;
    sent.push({ authorization: request.headers().authorization, body });
    const last = JSON.parse(body).messages.at(-1).content[0];
    const isAnswered = last.type === 'tool_result' || edits.length === 0;
    await route.fulfill({
      json: isAnswered
        ? { content: [{ type: 'text', text: reply }], stop_reason: 'end_turn' }
        : {
            content: [
              {
                type: 'tool_use',
                id: `call-${sent.length}`,
                name: 'edit_project',
                input: { edits },
              },
            ],
            stop_reason: 'tool_use',
          },
    });
  });
  return sent;
}

const storeSession = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem(
      'mawimbi-agent-session',
      JSON.stringify({
        accessToken: 'token',
        refreshToken: 'refresh',
        expiresAt: Date.now() + 3_600_000,
      }),
    ),
  );

async function openProject(page: Page, { isSignedIn = true } = {}) {
  await listenToOutput(page);
  if (isSignedIn) await storeSession(page);
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeWavFixture(plucks),
        fileName: 'guitar.wav',
        instrument: 'guitar',
        volume: 90,
        effects: dry,
      },
      {
        file: makeWavFixture([
          { kind: 'tone', seconds: FILE_S, frequencyHz: VOCALS_HZ },
        ]),
        fileName: 'vocals.wav',
        instrument: 'vocals',
        volume: 90,
        effects: dry,
      },
    ],
  });
  await page.goto(PROJECT_URL);
  await expectTracks(page, 2);
}

const sheet = (page: Page) =>
  page.getByRole('region', { name: 'Ask for a change' });
const field = (page: Page) =>
  page.getByRole('textbox', { name: 'Ask for a change' });
const inSheet = (page: Page, name: string) =>
  sheet(page).getByRole('button', { name, exact: true });

const openSheet = (page: Page) => page.getByTitle('Ask for a change').click();

async function ask(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press('Enter');
}

const getProject = (page: Page) =>
  page.evaluate(() => window.__mawimbi!.project!.getState());

/** The share of the time in which the guitar or its echo sounds. */
async function measureGuitarTime(page: Page): Promise<number> {
  const stop = await recordOutput(page);
  const start = await page.evaluate(() =>
    window.__mawimbi!.playback.getEngineTime(),
  );
  await expect
    .poll(() => page.evaluate(() => window.__mawimbi!.playback.getEngineTime()))
    .toBeGreaterThan(start + 2 * BAR_S);
  const { samples, sampleRate } = await stop();
  const count = Math.floor(samples.length / sampleRate / WINDOW_S);
  const levels = Array.from({ length: count }, (_, i) => {
    const part = cut(samples, sampleRate, i * WINDOW_S, (i + 1) * WINDOW_S);
    return getLevelAt(part, sampleRate, GUITAR_HZ);
  });
  return levels.filter((level) => level > ECHO_LEVEL).length / count;
}

/** A pluck fills 7 % of a bar, and the windows at its edges count too. */
const PLUCK_SHARE = 0.04;
const DRY_SHARE = 0.16;
const ECHO_SHARE = 0.2;

async function expectDryGuitar(page: Page) {
  const share = await measureGuitarTime(page);
  // Silence is no proof of a guitar without echo.
  expect(share).toBeGreaterThan(PLUCK_SHARE);
  expect(share).toBeLessThan(DRY_SHARE);
}

test('echo is heard while playing, and gone after one tap, also after a reload', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await scriptServer(
    page,
    [{ type: 'set_effect', track: 't2', effect: 'echo', amount: 60 }],
    'The guitar has some echo now.',
  );
  await openProject(page);
  const before = await getProject(page);
  await page.getByTitle('Play').click();
  await expectDryGuitar(page);

  await openSheet(page);
  await ask(page, 'Add some echo to the guitar');

  await expect(sheet(page)).toContainText('The guitar has some echo now.');
  await expect(sheet(page)).toContainText('Guitar · Echo0 → 60');
  await expect(page.getByTitle('Pause')).toBeVisible();
  expect(await measureGuitarTime(page)).toBeGreaterThan(ECHO_SHARE);

  await inSheet(page, 'Undo').click();
  await expect(sheet(page)).toContainText('Undone');
  // The last echoes fade first.
  await expect(() => expectDryGuitar(page)).toPass({ timeout: 20_000 });

  const withoutAnalysis = async () =>
    (await getProject(page)).tracks.map(({ effects, volume }) => ({
      effects,
      volume,
    }));
  const expected = before.tracks.map(({ effects, volume }) => ({
    effects,
    volume,
  }));
  expect(await withoutAnalysis()).toEqual(expected);
  // Saving waits a moment for more changes.
  await expect.poll(() => getStoredEcho(page)).toBe(0);
  await page.reload();
  await expectTracks(page, 2, { timeout: RELOAD_TIMEOUT_MS });
  expect(await withoutAnalysis()).toEqual(expected);
  await page.getByTitle('Play').click();
  await expectDryGuitar(page);
});

async function getStoredEcho(page: Page) {
  return page.evaluate(async (id) => {
    const modulePath = '/src/features/storage/ProjectStorageService.ts';
    const storage: typeof import('../src/features/storage/ProjectStorageService') =
      await import(/* @vite-ignore */ modulePath);
    const project = await storage.loadProject(id);
    return project!.tracks[0].effects?.echo;
  }, PROJECT.id);
}

async function expectVocalsAt(page: Page, heard: number, absent: number) {
  await expect
    .poll(() => getOutputLevel(page, heard), { timeout: PITCH_TIMEOUT_MS })
    .toBeGreaterThan(AUDIBLE);
  await expect.poll(() => getOutputLevel(page, absent)).toBeLessThan(ABSENT);
}

test('a new pitch is heard while playing, and gone after one tap, also after a reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await scriptServer(
    page,
    [{ type: 'set_pitch', track: 't1', semitones: -2 }],
    'The vocals are two semitones lower.',
  );
  await openProject(page);
  await page.getByTitle('Play').click();
  await expectVocalsAt(page, VOCALS_HZ, SHIFTED_VOCALS_HZ);

  await openSheet(page);
  await ask(page, 'Pitch the vocals down two semitones');
  await expect(sheet(page)).toContainText('Vocals · Pitch0 → −2');
  await expectVocalsAt(page, SHIFTED_VOCALS_HZ, VOCALS_HZ);
  await expect(sheet(page)).not.toContainText('Preparing');

  await inSheet(page, 'Undo').click();
  await expectVocalsAt(page, VOCALS_HZ, SHIFTED_VOCALS_HZ);
  await expect(inSheet(page, 'Redo')).toBeVisible();

  await page.waitForLoadState('networkidle');
  await page.reload();
  await expectTracks(page, 2, { timeout: RELOAD_TIMEOUT_MS });
  await page.getByTitle('Play').click();
  await expectVocalsAt(page, VOCALS_HZ, SHIFTED_VOCALS_HZ);
});

/** Fast, so that a section is short. */
const BEAT_S = 0.25;
const PART_S = 16 * BEAT_S;
/** An onset is found this much early, and the app puts it right. */
const ONSET_LEAD_S = 0.013;
/** Four parts, each with a tone of its own. */
const PARTS_HZ = [440, 660, 880, 1100];

/** A song of four sections, in which every part can be told from the others. */
async function openSong(page: Page) {
  await storeSession(page);
  const tones = PARTS_HZ.map((frequencyHz): WavSegment => {
    return { kind: 'tone', seconds: PART_S, frequencyHz };
  });
  await seedProject(page, {
    ...PROJECT,
    tracks: [
      {
        file: makeWavFixture(tones),
        fileName: 'lead.wav',
        instrument: 'guitar',
        volume: 90,
        effects: dry,
        tempo: { bpm: 60 / BEAT_S, confidence: 4 },
        // So few notes for so many beats would be taken for hits.
        unit: 'note',
      },
    ],
  });
  await seedAnalysis(page, 'track-0', {
    notes: PARTS_HZ.map((_, i) => ({
      midi: 69 + i,
      start: i * PART_S,
      seconds: 0.9 * PART_S,
    })),
    beatSeconds: BEAT_S,
    seconds: PARTS_HZ.length * PART_S,
    firstBeat: -ONSET_LEAD_S,
  });
  await page.goto(PROJECT_URL);
  await expectTracks(page, 1);
}

async function expectParts(page: Page, order: number[]) {
  const sound = await exportSound(page);
  expect(sound.samples.length / sound.sampleRate).toBeCloseTo(
    order.length * PART_S,
    1,
  );
  order.forEach((part, i) => {
    const middle: [number, number] = [i * PART_S + 0.5, i * PART_S + 1.5];
    PARTS_HZ.forEach((frequencyHz, other) => {
      const level = levelIn(sound, middle, frequencyHz);
      if (other === part) expect(level).toBeGreaterThan(AUDIBLE);
      else expect(level).toBeLessThan(ABSENT);
    });
  });
}

test('"repeat this part" is heard, and gone after one tap', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const sent = await scriptServer(
    page,
    [
      {
        type: 'repeat',
        track: 'song',
        what: { type: 'selection' },
        times: 1,
        until_second: null,
      },
    ],
    'You hear it twice now.',
  );
  await openSong(page);
  await openEditSheet(page);
  await goToMix(page);
  await scrubTo(page, PART_S + 0.1);
  await selectPart(page, 'Section');
  await expect(status(page)).toContainText('0:04.0 – 0:08.0');
  await page.getByRole('button', { name: 'Close' }).click();

  // The selection stays when its sheet is gone.
  await openSheet(page);
  await expect(sheet(page)).toContainText('Selected: 0:04.0 to 0:08.0');
  await ask(page, 'Repeat this part');
  await expect(sheet(page)).toContainText('You hear it twice now.');
  await expect(sheet(page)).toContainText('Guitar · Longer0:16 → 0:20');
  await expect(inSheet(page, 'Undo')).toBeInViewport({ ratio: 1 });
  await expectParts(page, [0, 1, 1, 2, 3]);

  const { content } = JSON.parse(sent[0].body).messages[0];
  expect(content.map((block: Edit) => block.type)).toEqual(['text', 'text']);
  const project = JSON.parse(content[0].text.replace(/<.?project>/g, ''));
  expect(project.selection).toEqual({
    track: 'song',
    from: { second: 4, beat: 17 },
    to: { second: 8, beat: 33 },
  });
  // Notes, but far too short for a sound.
  expect(project.tracksFromTopToBottom[0].noteCount).toBe(PARTS_HZ.length);
  expect(sent[0].body.length).toBeLessThan(2_000);

  await inSheet(page, 'Undo').click();
  await expect(sheet(page)).toContainText('Undone');
  await expectParts(page, [0, 1, 2, 3]);

  await inSheet(page, 'Take the selection off').click();
  await ask(page, 'And now?');
  await expect.poll(() => sent.length).toBeGreaterThan(2);
  expect(sent.at(-1)!.body).toContain('\\"selection\\":null');
});

test('says what is sent before the first request, and sends no audio', async ({
  page,
}) => {
  const sent = await scriptServer(page, [], 'It has two tracks.');
  await openProject(page, { isSignedIn: false });
  await openSheet(page);

  await expect(sheet(page)).toContainText('arrangement and notes');
  await expect(sheet(page)).toContainText('Your audio is never sent');
  await expect(field(page)).toHaveCount(0);
  // Google and Identity are played by the development server.
  await inSheet(page, 'Sign in with Google').click();
  await expect(page).toHaveURL(PROJECT_URL);
  await inSheet(page, 'Add a bit of echo to the guitar').click();
  await expect(sheet(page)).toContainText('It has two tracks.');

  expect(sent).toHaveLength(1);
  expect(sent[0].authorization).toBe('Bearer development');
  const { messages } = JSON.parse(sent[0].body);
  expect(messages).toHaveLength(1);
  // Text and nothing else, and far too short for a sound.
  expect(messages[0].content.map((block: Edit) => block.type)).toEqual([
    'text',
    'text',
  ]);
  expect(sent[0].body.length).toBeLessThan(2_000);

  await page.reload();
  await expectTracks(page, 2, { timeout: RELOAD_TIMEOUT_MS });
  await openSheet(page);
  await expect(field(page)).toBeVisible();
});

test('shows no change that the agent only claims', async ({ page }) => {
  await scriptServer(page, [], 'I muted the guitar.');
  await openProject(page);
  await openSheet(page);
  await ask(page, 'Mute the guitar');

  await expect(sheet(page)).toContainText('I muted the guitar.');
  await expect(sheet(page)).not.toContainText('→');
  await expect(inSheet(page, 'Undo')).toHaveCount(0);
});

const respond = (status: number, error: string) => (route: Route) =>
  route.fulfill({ status, json: { error } });

const FAILURES: [string, (route: Route) => Promise<void>, RegExp][] = [
  ['without a connection', (route) => route.abort(), /No connection/],
  [
    'when there are too many requests',
    respond(429, 'too_many_requests'),
    /Try again in a minute/,
  ],
  [
    "when the month's limit is reached",
    respond(502, 'limit_reached'),
    /back next month/,
  ],
  [
    'when the server is not there',
    (route) => route.fulfill({ body: '<html></html>' }),
    /did not answer/,
  ],
];

for (const [name, answer, sentence] of FAILURES) {
  test(`says so ${name}, keeps the text, and the rest works`, async ({
    page,
  }) => {
    await openProject(page);
    await page.route('**/api/agent', answer);
    await openSheet(page);
    await ask(page, 'Guitar down');

    await expect(sheet(page)).toContainText(sentence);
    await expect(field(page)).toHaveValue('Guitar down');

    await page.getByTitle('Close').click();
    await page.getByTitle('Show mixer').click();
    const fader = page.getByRole('slider').first();
    const before = await fader.getAttribute('aria-valuenow');
    await fader.press('ArrowLeft');
    await expect(fader).not.toHaveAttribute('aria-valuenow', before!);
  });
}

test('asks to sign in again when that has ended, and keeps the text', async ({
  page,
}) => {
  await openProject(page);
  await page.route('**/api/agent', respond(401, 'not_signed_in'));
  await openSheet(page);
  await ask(page, 'Guitar down');

  await expect(sheet(page)).toContainText('You are no longer signed in');
  await inSheet(page, 'Sign in with Google').click();
  await expect(inSheet(page, 'Sign in with Google')).toHaveCount(0);
  await expect(field(page)).toHaveValue('Guitar down');
});

test('says so when the account has no invitation, and the rest works', async ({
  page,
}) => {
  await openProject(page, { isSignedIn: false });
  await page.route('**/.netlify/identity/authorize*', (route) =>
    route.fulfill({
      status: 302,
      headers: {
        location:
          '/#error=access_denied&error_description=Signups+not+allowed+for+this+instance',
      },
    }),
  );
  await openSheet(page);
  await inSheet(page, 'Sign in with Google').click();

  await expect(page.getByText(/has no invitation/)).toBeVisible();
  await expect(page).toHaveURL(PROJECT_URL);
  await expect(inSheet(page, 'Sign in with Google')).toBeVisible();
  // It stays until it is closed, and is over the buttons as long.
  await page.getByLabel('Close toast').click();
  await page.getByTitle('Close').click();
  await page.getByTitle('Play').click();
  await expect(page.getByTitle('Pause')).toBeVisible();
});

test('an invitation is accepted by signing in, and can be signed out of', async ({
  page,
}) => {
  const asked = page.waitForRequest('**/.netlify/identity/authorize*');
  await page.goto('/#invite_token=abc');

  expect(new URL((await asked).url()).search).toBe(
    '?provider=google&invite_token=abc',
  );
  await expect(page.getByText(/You are signed in/)).toBeVisible();
  await expect(page).toHaveURL('/');

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await openProject(page, { isSignedIn: false });
  await openSheet(page);
  await expect(inSheet(page, 'Sign in with Google')).toBeVisible();
});

test('gives up when no answer comes, and keeps the text', async ({ page }) => {
  // The page's own timers stand still, but not this one.
  await page.addInitScript(() => {
    const original = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => original(ms === 60_000 ? 300 : ms);
  });
  await openProject(page);
  await page.route('**/api/agent', () => {});
  await openSheet(page);
  await ask(page, 'Guitar down');

  await expect(sheet(page)).toContainText('The answer took too long');
  await expect(field(page)).toHaveValue('Guitar down');
});

/** Holds back an answer that would change the guitar. */
async function askWithoutAnswer(page: Page): Promise<() => Promise<void>> {
  let finish = () => {};
  let markDone = () => {};
  const isDone = new Promise<void>((resolve) => (markDone = resolve));
  const isAsked = new Promise<void>((resolve) => {
    void page.route('**/api/agent', async (route) => {
      const answer = new Promise<void>((done) => (finish = done));
      resolve();
      await answer;
      const input = { edits: [{ type: 'set_volume', track: 't2', volume: 1 }] };
      const call = {
        type: 'tool_use',
        id: 'call',
        name: 'edit_project',
        input,
      };
      await route
        .fulfill({ json: { content: [call], stop_reason: 'tool_use' } })
        // The page has dropped the request.
        .catch(() => {});
      markDone();
    });
  });
  await openSheet(page);
  await ask(page, 'Guitar down');
  await isAsked;
  return () => {
    finish();
    return isDone;
  };
}

test('nothing changes after the project is left during a request', async ({
  page,
}) => {
  await openProject(page);
  const finish = await askWithoutAnswer(page);

  await page.locator('.floating-back-button').click();
  await expect(page).toHaveURL('/');
  await finish();
  await page.goto(PROJECT_URL);
  await expectTracks(page, 2);
  expect((await getProject(page)).tracks[0].volume).toBe(90);
});

test('nothing changes after recording is armed during a request', async ({
  page,
}) => {
  await openProject(page);
  const finish = await askWithoutAnswer(page);

  await page.getByTitle('Show recording').click();
  await page.getByTitle('Record', { exact: true }).click();
  await finish();
  await page.getByTitle('Stop').click({ timeout: COUNT_IN_TIMEOUT_MS });
  // The take is a track of its own.
  await expectTracks(page, 3);
  const hideRecording = page.getByTitle('Hide recording');
  if (await hideRecording.isVisible()) await hideRecording.click();
  await openSheet(page);

  await expect(sheet(page)).toContainText('Stopped.');
  expect((await getProject(page)).tracks[0].volume).toBe(90);
});

test('writing a space does not start the music', async ({ page }) => {
  await openProject(page);
  await openSheet(page);
  await field(page).pressSequentially('a b');

  await expect(field(page)).toHaveValue('a b');
  await expect(page.getByTitle('Play')).toBeVisible();
});

test('the field stays above an on-screen keyboard, in text that iOS leaves alone', async ({
  page,
}) => {
  await openProject(page);
  await openSheet(page);
  await expect(field(page)).toHaveCSS('font-size', '16px');

  const KEYBOARD_PX = 300;
  await page.evaluate((keyboard) => {
    const viewport = window.visualViewport!;
    const height = window.innerHeight - keyboard;
    Object.defineProperty(viewport, 'height', { get: () => height });
    viewport.dispatchEvent(new Event('resize'));
  }, KEYBOARD_PX);

  await expect
    .poll(async () => {
      const box = (await field(page).boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThan(844 - KEYBOARD_PX);
  // The transport moves along, and the picture keeps its own part.
  await expect
    .poll(async () => {
      const play = (await page.getByTitle('Play').boundingBox())!;
      const sheetBox = (await sheet(page).boundingBox())!;
      return play.y > 0 && play.y + play.height < sheetBox.y;
    })
    .toBe(true);
});
