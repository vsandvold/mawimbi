import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  uploadAudioFile,
  type WavSegment,
} from './fixtures';
import {
  openSheet,
  select,
  slider,
  status,
  chooseMode,
  tap,
} from './helpers/editSheet';
import {
  cut,
  getLevelAt,
  getOnsetTimes,
  getRms,
  getTuningCents,
} from './helpers/measureSound';
import {
  getEffectsHash,
  getFirstTrackId,
  waitForMelody,
} from './helpers/mawimbiBridge';
import {
  getOutputLevel,
  listenToOutput,
  recordOutput,
  type Recording,
} from './helpers/soundOutput';
import { seedProject } from './helpers/seedProject';
import { expectTracks, median } from './helpers/stringMode';
import { readWavFile, type WavFile } from './helpers/wavFile';
import type { Page } from '@playwright/test';
import { redo, undo } from './helpers/history';

/**
 * First the render alone: is the result in tune, on time, as long as the
 * original, and are the sides kept apart? Then the app: what comes out of the
 * speakers, and what the picture is drawn from.
 */

const SEMITONES = [-12, -2, 3, 12];
const TONE_HZ = 440;
const RIGHT_HZ = 660;
const MAX_CENTS_OFF = 10;
const MAX_ONSET_OFF_S = 0.01;
const ATTACK_S = 0.02;
/** One decibel below the level of the rest of the tone. */
const FULL_LEVEL = 0.89;
/** Short, because a longer one would miss a tone that is a few cents off. */
const LEVEL_WINDOW_S = 0.2;
/** The tones go in at 0.5. */
const MIN_OWN_LEVEL = 0.4;
/** 40 dB below the tone that belongs on that side. */
const MAX_CROSSTALK = 0.01;

function shiftPitch(
  page: Page,
  { channels, sampleRate }: WavFile,
  semitones: number,
  kind: 'voice' | 'other' = 'other',
): Promise<Float32Array[]> {
  return page.evaluate(
    async ({ channels, sampleRate, semitones, isVoice }) => {
      const modulePath = '/src/features/tracks/renderPitch.ts';
      const { default: renderPitch } = await import(modulePath);
      const buffer = new AudioBuffer({
        numberOfChannels: channels.length,
        length: channels[0].length,
        sampleRate,
      });
      channels.forEach((samples, channel) =>
        buffer.copyToChannel(Float32Array.from(samples), channel),
      );
      const shifted: AudioBuffer = await renderPitch(buffer, {
        semitones,
        isVoice,
      });
      return channels.map((_, channel) => shifted.getChannelData(channel));
    },
    { channels, sampleRate, semitones, isVoice: kind === 'voice' },
  );
}

test('a voice is as loud as before, and the next render is no voice', async ({
  page,
}) => {
  await page.goto('/');
  const sung = readWavFile(
    makeWavFixture([
      { kind: 'note', seconds: 2, midis: [57], partials: [1, 1, 0.5, 0.2] },
    ]),
  );
  const before = await shiftPitch(page, sung, 12);
  const [voice] = await shiftPitch(page, sung, 12, 'voice');
  expect(getRms(voice) / getRms(sung.channels[0])).toBeCloseTo(1, 1);
  const difference = voice.map((sample, i) => sample - before[0][i]);
  expect(getRms(difference)).toBeGreaterThan(0.1 * getRms(voice));
  // The library goes on with the settings of the last render.
  const after = await shiftPitch(page, sung, 12);
  expect(getRms(after[0].map((s, i) => s - before[0][i]))).toBeLessThan(0.001);
});

const shiftedHz = (frequencyHz: number, semitones: number) =>
  frequencyHz * 2 ** (semitones / 12);

// As an audio worklet, the library was stuck after about 125 (#671).
test('renders as often as one likes', async ({ page }) => {
  await page.goto('/');
  const tone = readWavFile(
    makeWavFixture([{ kind: 'tone', seconds: 0.1, frequencyHz: TONE_HZ }]),
  );
  for (let i = 0; i < 150; i++) await shiftPitch(page, tone, 1);
});

for (const semitones of SEMITONES) {
  test.describe(`${semitones} semitones`, () => {
    test.beforeEach(({ page }) => page.goto('/'));

    test('a tone is in tune, as long as before, and loud from the start', async ({
      page,
    }) => {
      const tone = readWavFile(
        makeWavFixture([{ kind: 'tone', seconds: 3, frequencyHz: TONE_HZ }]),
      );
      const { sampleRate } = tone;
      const [shifted] = await shiftPitch(page, tone, semitones);

      expect(shifted.length).toBe(tone.channels[0].length);
      const middle = cut(shifted, sampleRate, 0.5, 2.5);
      const centsOff = getTuningCents(
        middle,
        sampleRate,
        shiftedHz(TONE_HZ, semitones),
      );
      expect(Math.abs(centsOff)).toBeLessThan(MAX_CENTS_OFF);

      const attack = cut(shifted, sampleRate, 0, ATTACK_S);
      expect(getRms(attack) / getRms(middle)).toBeGreaterThan(FULL_LEVEL);
    });

    test('clicks stay in time', async ({ page }) => {
      const clickTimes = [0.25, 0.75, 1.25, 1.75];
      const click: WavSegment[] = [
        { kind: 'silence', seconds: 0.25 },
        { kind: 'burst', seconds: 0.03 },
        { kind: 'silence', seconds: 0.22 },
      ];
      const clicks = readWavFile(
        makeWavFixture(clickTimes.flatMap(() => click)),
      );
      const [shifted] = await shiftPitch(page, clicks, semitones);

      const onsets = getOnsetTimes(shifted, clicks.sampleRate);
      expect(onsets).toHaveLength(clickTimes.length);
      clickTimes.forEach((time, i) => {
        expect(Math.abs(onsets[i] - time)).toBeLessThan(MAX_ONSET_OFF_S);
      });
    });

    test('left and right stay apart', async ({ page }) => {
      const stereo = readWavFile(
        makeStereoWavFixture({
          left: [{ kind: 'tone', seconds: 2, frequencyHz: TONE_HZ }],
          right: [{ kind: 'tone', seconds: 2, frequencyHz: RIGHT_HZ }],
        }),
      );
      const sides = await shiftPitch(page, stereo, semitones);

      const [left, right] = sides.map((side) => {
        const middle = cut(side, stereo.sampleRate, 1, 1 + LEVEL_WINDOW_S);
        return [TONE_HZ, RIGHT_HZ].map((frequencyHz) =>
          getLevelAt(
            middle,
            stereo.sampleRate,
            shiftedHz(frequencyHz, semitones),
          ),
        );
      });
      const [leftOwn, leftOther] = left;
      const [rightOther, rightOwn] = right;
      expect(leftOwn).toBeGreaterThan(MIN_OWN_LEVEL);
      expect(rightOwn).toBeGreaterThan(MIN_OWN_LEVEL);
      expect(leftOther / rightOwn).toBeLessThan(MAX_CROSSTALK);
      expect(rightOther / leftOwn).toBeLessThan(MAX_CROSSTALK);
    });
  });
}

test.describe('in a project', () => {
  const LONG_TONE: WavSegment[] = [
    { kind: 'tone', seconds: 30, frequencyHz: TONE_HZ },
  ];
  const TONE_MIDI = 69;
  // Tones play at about 0.1 or more; what is absent measures below 0.0001.
  const AUDIBLE = 0.05;
  const ABSENT = 0.002;
  const TIMEOUT_MS = 20_000;
  const MAX_SILENCE_S = 0.05;
  const WINDOW_S = 0.005;

  async function openProject(page: Page, segments: WavSegment[]) {
    await listenToOutput(page);
    await page.goto('/project/test-id');
    await uploadAudioFile(page, makeWavFixture(segments));
    await expectTracks(page, 1);
  }

  async function openDrawer(page: Page) {
    await openSheet(page);
    await select(page, 'Track');
  }

  async function play(page: Page) {
    await page.getByTitle('Play').click();
  }

  async function expectOnly(page: Page, semitones: number, among: number[]) {
    await expect
      .poll(() => getOutputLevel(page, shiftedHz(TONE_HZ, semitones)), {
        timeout: TIMEOUT_MS,
      })
      .toBeGreaterThan(AUDIBLE);
    for (const other of among) {
      if (other === semitones) continue;
      await expect
        .poll(() => getOutputLevel(page, shiftedHz(TONE_HZ, other)))
        .toBeLessThan(ABSENT);
    }
  }

  function setPitch(page: Page, semitones: number) {
    return page.evaluate((value) => {
      const { edit, getState } = window.__mawimbi!.project!;
      const { trackId } = getState().tracks[0];
      return edit([['SET_TRACK_PITCH', { trackId, semitones: value }]]);
    }, semitones);
  }

  /**
   * From inside the page: on a busy machine, a render is done before the next
   * tap arrives from out here, and is then rightly heard.
   */
  function stepUpQuickly(page: Page, times: number) {
    return slider(page, 'Pitch').evaluate(async (element, times) => {
      for (let i = 0; i < times; i++) {
        element.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
        );
        await new Promise((resolve) => setTimeout(resolve));
      }
    }, times);
  }

  function getLongestSilence({ samples, sampleRate }: Recording): number {
    const size = Math.round(WINDOW_S * sampleRate);
    const levels: number[] = [];
    for (let i = 0; i + size <= samples.length; i += size) {
      levels.push(getRms(samples.subarray(i, i + size)));
    }
    const threshold = median(levels) / 10;
    let longest = 0;
    let current = 0;
    for (const level of levels) {
      current = level < threshold ? current + 1 : 0;
      longest = Math.max(longest, current);
    }
    return longest * WINDOW_S;
  }

  test('a change while playing is heard without a gap, at the same volume', async ({
    page,
  }) => {
    await openProject(page, LONG_TONE);
    await openDrawer(page);
    await play(page);
    await expectOnly(page, 0, [0, 1]);

    const stop = await recordOutput(page);
    await tap(page, 'Higher');
    await expect(slider(page, 'Pitch')).toHaveAttribute('aria-valuetext', '+1');
    await expectOnly(page, 1, [0, 1]);
    const recording = await stop();

    expect(getLongestSilence(recording)).toBeLessThan(MAX_SILENCE_S);
    const { samples, sampleRate } = recording;
    const seconds = samples.length / sampleRate;
    const before = cut(samples, sampleRate, 0, LEVEL_WINDOW_S);
    const after = cut(samples, sampleRate, seconds - LEVEL_WINDOW_S, seconds);
    expect(getRms(after) / getRms(before)).toBeCloseTo(1, 1);
  });

  test('of several quick changes, only the last value is heard', async ({
    page,
  }) => {
    await openProject(page, LONG_TONE);
    await openDrawer(page);
    await play(page);
    await expectOnly(page, 0, [0, 1, 2, 3]);

    await chooseMode(page, 'Pitch');
    const stop = await recordOutput(page);
    await stepUpQuickly(page, 3);
    await expectOnly(page, 3, [0, 1, 2, 3]);
    const { samples, sampleRate } = await stop();

    const seconds = samples.length / sampleRate;
    for (let at = 0; at + LEVEL_WINDOW_S < seconds; at += LEVEL_WINDOW_S) {
      const part = cut(samples, sampleRate, at, at + LEVEL_WINDOW_S);
      // The exchange itself is a short crossfade, which holds a little of all.
      for (const skipped of [1, 2]) {
        const level = getLevelAt(part, sampleRate, shiftedHz(TONE_HZ, skipped));
        expect(level).toBeLessThan(AUDIBLE);
      }
    }
  });

  test('the echo stays in time', async ({ page }) => {
    await openProject(page, [
      { kind: 'tone', seconds: 0.1, frequencyHz: TONE_HZ },
      { kind: 'silence', seconds: 4 },
    ]);
    await page.evaluate(() => {
      const { edit, getState } = window.__mawimbi!.project!;
      const { trackId } = getState().tracks[0];
      edit([
        ['SET_TRACK_EFFECT', { trackId, effectId: 'echo', amount: 100 }],
        ['SET_TRACK_PITCH', { trackId, semitones: 12 }],
      ]);
    });
    await openDrawer(page);
    await expect(status(page)).not.toContainText('changing…');

    // Starts the context, which is what gives the recorder a clock. After the
    // tone, or its echoes would still be there in the recording.
    await page.evaluate(() => window.__mawimbi!.playback.seekTo(2));
    await play(page);
    await page.getByTitle('Pause').click();
    await page.evaluate(() => window.__mawimbi!.playback.seekTo(0));
    const stop = await recordOutput(page);
    await play(page);
    await expect
      .poll(() =>
        page.evaluate(() => window.__mawimbi!.playback.getEngineTime()),
      )
      .toBeGreaterThan(1);
    const { samples, sampleRate } = await stop();

    const first = getOnsetTimes(samples, sampleRate)[0];
    const ECHO_S = 0.25;
    for (const echo of [0, 1, 2]) {
      const start = first + echo * ECHO_S + 0.02;
      const part = cut(samples, sampleRate, start, start + 0.06);
      expect(getLevelAt(part, sampleRate, 2 * TONE_HZ)).toBeGreaterThan(0.02);
      const pause = cut(samples, sampleRate, start + 0.12, start + 0.2);
      expect(getRms(pause)).toBeLessThan(getRms(part) / 10);
    }
  });

  test('undo, redo and a reload each sound right', async ({ page }) => {
    // 21 s on a free machine, and three times that on a slow one.
    test.setTimeout(120_000);
    await openProject(page, LONG_TONE);
    await setPitch(page, 1);
    await setPitch(page, 4);
    await play(page);
    await expectOnly(page, 4, [0, 1, 4]);

    // Open for all of them: opening and closing it for each took most of the
    // test, which then ran out of time on a slow machine.
    await page.getByTitle('Recording', { exact: true }).click();
    await page.locator('.bottom-sheet').waitFor();
    await undo(page);
    await expectOnly(page, 1, [0, 1, 4]);
    await undo(page);
    await expectOnly(page, 0, [0, 1, 4]);
    await redo(page);
    await expectOnly(page, 1, [0, 1, 4]);
    // Deleting the track and getting it back
    for (let i = 0; i < 2; i++) await undo(page);
    await expect(page.locator('.string-mode__track')).toHaveCount(0);
    for (let i = 0; i < 2; i++) await redo(page);
    await expectOnly(page, 1, [0, 1, 4]);

    await page.reload();
    await expectTracks(page, 1);
    await play(page);
    await expectOnly(page, 1, [0, 1, 4]);
  });

  test('a render does not follow into the next project', async ({ page }) => {
    await openProject(page, LONG_TONE);
    const messages: string[] = [];
    page.on('console', (message) => messages.push(message.text()));
    // Opened first: on a slow machine, that takes longer than the render.
    await openDrawer(page);
    await setPitch(page, 5);
    await expect(status(page)).toContainText('changing…');

    await page.getByRole('link', { name: 'Back' }).click();
    await page.getByTitle('New project').click();
    await uploadAudioFile(
      page,
      makeWavFixture([{ kind: 'tone', seconds: 30, frequencyHz: 1000 }]),
    );
    await expectTracks(page, 1);
    // Queues behind the render that was left, so after it there is nothing.
    await setPitch(page, 1);
    await play(page);
    await expect
      .poll(() => getOutputLevel(page, shiftedHz(1000, 1)), {
        timeout: TIMEOUT_MS,
      })
      .toBeGreaterThan(AUDIBLE);
    for (const semitones of [0, 5]) {
      expect(
        await getOutputLevel(page, shiftedHz(TONE_HZ, semitones)),
      ).toBeLessThan(ABSENT);
    }
    expect(messages.filter((text) => /\[(pitch|pieces)\]/.test(text))).toEqual(
      [],
    );
  });

  test('the ribbon moves along, the stored notes stay', async ({ page }) => {
    test.setTimeout(60_000);
    await openProject(page, [{ kind: 'note', seconds: 3, midis: [TONE_MIDI] }]);
    const trackId = await getFirstTrackId(page);
    const readMidi = async () => {
      const pitches = await page.evaluate(
        (id) => [
          ...(window.__mawimbi!.trackAnalysis.getPercepts(id)?.pitch ?? []),
        ],
        trackId,
      );
      return median(pitches.filter(Number.isFinite));
    };
    const melody = await waitForMelody(page, trackId);
    expect(await readMidi()).toBeCloseTo(TONE_MIDI, 0);

    for (const semitones of [-12, 7]) {
      await setPitch(page, semitones);
      await expect
        .poll(() => getEffectsHash(page, trackId), { timeout: TIMEOUT_MS })
        .toContain(`pitch${semitones}`);
      // Two bins of the analysis are a semitone.
      expect(Math.abs((await readMidi()) - TONE_MIDI - semitones)).toBeLessThan(
        1,
      );
    }
    expect(await waitForMelody(page, trackId)).toEqual(melody);
  });

  // Loudest at 700 Hz, as an "a" is, whoever sings it and however high.
  const SUNG_HZ = 110;
  const FORMANT_HZ = 700;
  const FORMANT_WIDTH_HZ = 150;
  const VOWEL: WavSegment = {
    kind: 'note',
    seconds: 20,
    midis: [45],
    partials: Array.from({ length: 20 }, (_, i) =>
      Math.exp(
        -(((SUNG_HZ * (i + 1) - FORMANT_HZ) / FORMANT_WIDTH_HZ) ** 2) / 2,
      ),
    ),
  };

  for (const { instrument, stays } of [
    { instrument: 'vocals', stays: true },
    { instrument: 'guitar', stays: false },
  ] as const) {
    test(`the vowel of ${instrument} ${stays ? 'stays' : 'moves along'} @webkit`, async ({
      page,
    }) => {
      const SEMITONES_UP = 7;
      await listenToOutput(page);
      const file = makeWavFixture([VOWEL]);
      const track = { file, duration: VOWEL.seconds, instrument };
      await seedProject(page, {
        id: 'sung',
        title: 'Sung',
        tracks: [{ ...track, pitchSemitones: SEMITONES_UP }],
      });
      await page.goto('/project/sung');
      await expectTracks(page, 1);
      await play(page);

      const getPartial = (partial: number) =>
        getOutputLevel(page, shiftedHz(partial * SUNG_HZ, SEMITONES_UP));
      // 659 Hz and 989 Hz: near where the vowel was, and where it moves to.
      await expect
        .poll(async () => (await getPartial(4)) + (await getPartial(6)), {
          timeout: TIMEOUT_MS,
        })
        .toBeGreaterThan(AUDIBLE);
      const near = await getPartial(4);
      const moved = await getPartial(6);
      // The library finds the vowel only roughly.
      if (stays) expect(near).toBeGreaterThan(moved);
      else expect(moved).toBeGreaterThan(2 * near);
    });
  }
});
