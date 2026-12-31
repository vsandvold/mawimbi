import { expect, makeWavFixture, test, type WavSegment } from './fixtures';
import type { Clip } from '../src/features/tracks/clips';
import { waitForBackgroundAnalysis } from './helpers/mawimbiBridge';
import {
  cut,
  getLevelAt,
  getPeak,
  getRms,
  traceTones,
} from './helpers/measureSound';
import { renderClips } from './helpers/renderClips';
import { seedProject } from './helpers/seedProject';
import {
  getOutputLevel,
  listenToOutput,
  recordOutput,
} from './helpers/soundOutput';
import {
  beamX,
  centreOf,
  DEFAULT_ZOOM,
  expectNotEmpty,
  expectTracks,
  pictureAt,
  readStage,
  rowProfile,
  waitForRibbons,
} from './helpers/stringMode';
import { catchWavDownload, type WavFile } from './helpers/wavFile';
import type { Page } from '@playwright/test';
import { redo, undo } from './helpers/history';

/** Pieces of a recording, played and exported (spec 013, milestone 3). */

const PROJECT = { id: 'clips', title: 'Clips' };
const TRACK = 'track-0';
const EDGE_S = 0.01;
/** The browser finds a sample by a time, which can be off by a rounding. */
const EXACT = 1e-6;
/** A fade may be half a sample off. */
const FADE_EXACT = 0.002;

const db = (ratio: number) => 20 * Math.log10(ratio);

const clip = (
  start: number,
  offset: number,
  length: number,
  rest: Partial<Clip> = {},
): Clip => ({ id: `${start}-${offset}`, start, offset, length, ...rest });

function getLargestDifference(a: Float32Array, b: Float32Array): number {
  return a.reduce(
    (max, sample, i) => Math.max(max, Math.abs(sample - b[i])),
    0,
  );
}

/** Pseudo-random, so that a failure can be repeated. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

/** Cuts a recording in many places, at times that are no whole samples. */
function cutRandomly(seconds: number, count: number): Clip[] {
  const random = createRandom(668);
  const lengths = Array.from({ length: count + 1 }, () => 0.2 + random());
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let start = 0;
  return lengths.map((share) => {
    const length = (share / total) * seconds;
    const piece = clip(start, start, length);
    start += length;
    return piece;
  });
}

for (const sampleRate of [44100, 48000]) {
  test.describe(`at ${sampleRate} Hz`, () => {
    const SECONDS = 20;
    const pieces = cutRandomly(SECONDS, 200);
    test.beforeEach(({ page }) => page.goto('/'));

    test('200 cuts alone are not heard', async ({ page }) => {
      const { recording, played } = await renderClips(page, {
        sampleRate,
        seconds: SECONDS,
        clips: pieces,
      });
      expect(getLargestDifference(recording, played)).toBe(0);
      expect(getPeak(played.subarray(recording.length))).toBe(0);
    });

    test('nor when playback starts between two samples', async ({ page }) => {
      const position = 7.0000123;
      const { recording, played } = await renderClips(page, {
        sampleRate,
        seconds: SECONDS,
        clips: pieces,
        position,
      });
      const rest = recording.subarray(Math.round(position * sampleRate));
      expect(getLargestDifference(rest, played)).toBeLessThan(EXACT);
    });

    test('200 pieces that are moved apart are each played to the sample', async ({
      page,
    }) => {
      const GAP_S = 0.0371;
      const moved = pieces.map((piece, i) => ({
        ...piece,
        start: piece.start + i * GAP_S,
      }));
      const { recording, played } = await renderClips(page, {
        sampleRate,
        seconds: SECONDS,
        clips: moved,
      });
      const toSamples = (seconds: number) => Math.round(seconds * sampleRate);
      const edge = toSamples(EDGE_S);
      moved.forEach(({ start, offset, length }, i) => {
        const [from, source, to] = [start, offset, start + length].map(
          toSamples,
        );
        const isFirst = i === 0;
        const isLast = i === moved.length - 1;
        const skip = isFirst ? 0 : edge;
        const difference = getLargestDifference(
          played.subarray(from + skip, to),
          recording.subarray(source + skip),
        );
        expect(difference, `piece ${i}`).toBeLessThan(EXACT);
        // Also the first sample, which a gain that comes late lets through.
        const faded = recording
          .slice(source, source + skip)
          .map((sample, j) => (sample * j) / edge);
        expect(
          getLargestDifference(played.subarray(from, from + skip), faded),
          `fade of piece ${i}`,
        ).toBeLessThan(FADE_EXACT);
        const afterwards = played.subarray(
          to + (isLast ? 0 : edge),
          to + toSamples(GAP_S) - 1,
        );
        expect(getPeak(afterwards), `after piece ${i}`).toBe(0);
      });
    });
  });
}

test.describe('no clicks', () => {
  const RATE = 48000;
  const TONE_HZ = 440;
  const TONE_LEVEL = 0.5;
  const CYCLE_S = 1 / TONE_HZ;
  /** At the peak of the tone, where a cut clicks the most. */
  const PEAK_S = 220.25 * CYCLE_S;
  const FAR_FROM_THE_TONE_HZ = [2000, 3000, 5000, 8000, 12000, 16000];
  const AROUND_S = 0.02;

  const getClickDb = (samples: Float32Array, time: number) => {
    const part = cut(samples, RATE, time - AROUND_S, time + AROUND_S);
    const levels = FAR_FROM_THE_TONE_HZ.map((hz) => getLevelAt(part, RATE, hz));
    return db(Math.max(...levels) / TONE_LEVEL);
  };

  test('where pieces begin, end or meet @webkit', async ({ page }) => {
    await page.goto('/');
    const removed = 100 * CYCLE_S;
    const pieces = [
      clip(0, 0, PEAK_S),
      // Later in the recording, but where the tone goes on the same.
      clip(PEAK_S, PEAK_S + removed, 0.5),
      // The other way up.
      clip(PEAK_S + 0.5, PEAK_S + 0.5 + 20.5 * CYCLE_S, 0.5),
      // After a pause, and softer from the middle on.
      clip(2, PEAK_S, 0.5),
      clip(2.5, PEAK_S + 0.5, 0.5, { gainDb: -12 }),
    ];
    const { recording, played } = await renderClips(page, {
      sampleRate: RATE,
      seconds: 4,
      frequencyHz: TONE_HZ,
      clips: pieces,
    });
    for (const { start, length } of pieces.slice(1)) {
      expect(getClickDb(played, start)).toBeLessThan(-60);
      expect(getClickDb(played, start + length)).toBeLessThan(-60);
    }
    const PERIOD_S = 4 * CYCLE_S;
    for (let t = PEAK_S - 0.05; t < PEAK_S + 0.05; t += PERIOD_S) {
      const level = getPeak(cut(played, RATE, t, t + PERIOD_S)) / TONE_LEVEL;
      expect(Math.abs(db(level))).toBeLessThan(3);
    }

    // The measurement hears a cut without a fade.
    const bare = recording.slice();
    bare.fill(0, Math.round(PEAK_S * RATE));
    expect(getClickDb(bare, PEAK_S)).toBeGreaterThan(-50);
  });
});

test.describe('in a project', () => {
  const TONES_HZ = [500, 1000, 1500, 2000];
  const TONE_S = 2;
  const SECONDS = TONES_HZ.length * TONE_S;
  const RECORDING: WavSegment[] = TONES_HZ.map((frequencyHz) => ({
    kind: 'tone',
    seconds: TONE_S,
    frequencyHz,
  }));
  /** 1500, 500, a pause, 1000 with fades, and 2000 from before its end. */
  const CLIPS = [
    clip(0, 4.5, 1),
    clip(1, 0.5, 1, { gainDb: -6 }),
    clip(2.5, 2.5, 1.2, { fadeIn: 0.6, fadeOut: 0.4 }),
    clip(3.5, 6.5, 1, { gainDb: 3 }),
  ];
  const CLIPS_END_S = 4.5;
  const dry = { crush: 0, tone: 0, echo: 0, space: 0 };
  /** Tones play at about 0.1 or more. */
  const AUDIBLE = 0.01;
  /** An exported file is rounded to 16 bits, one of which is 0.00003. */
  const ALIKE = 0.0005;
  const TIMEOUT_MS = 20_000;

  type SeedTrack = Parameters<typeof seedProject>[1]['tracks'][number];

  async function open(
    page: Page,
    segments: WavSegment[],
    track: Partial<SeedTrack> = {},
  ) {
    await listenToOutput(page);
    const duration = segments.reduce((sum, { seconds }) => sum + seconds, 0);
    await seedProject(page, {
      ...PROJECT,
      tracks: [{ file: makeWavFixture(segments), duration, ...track }],
    });
    await page.goto(`/project/${PROJECT.id}`);
    await expectTracks(page, 1);
  }

  const play = (page: Page) => page.getByTitle('Play').click();
  const seekTo = (page: Page, time: number) =>
    page.evaluate((to) => window.__mawimbi!.playback.seekTo(to), time);
  const getEngineTime = (page: Page) =>
    page.evaluate(() => window.__mawimbi!.playback.getEngineTime());

  const setClips = (page: Page, clips: Clip[] | null) =>
    page.evaluate(
      ([trackId, value]) =>
        window.__mawimbi!.project!.edit([
          ['SET_TRACK_CLIPS', { trackId, clips: value }],
        ]),
      [TRACK, clips] as const,
    );

  const exportMix = async (page: Page): Promise<WavFile> =>
    (
      await catchWavDownload(page, () =>
        page.evaluate(() => window.__mawimbi!.project!.exportMix()),
      )
    ).wav;

  async function recordFrom(page: Page, position: number) {
    // Starts the context, which is what gives the recorder a clock. Without a
    // sound, or it would ring on into the recording.
    await setClips(page, [clip(60, 0, 1)]);
    await play(page);
    await page.getByTitle('Pause').click();
    await setClips(page, CLIPS);
    await seekTo(page, position);
    const stop = await recordOutput(page);
    await play(page);
    // It stops at the end by itself.
    await expect(page.getByTitle('Play')).toBeVisible({ timeout: TIMEOUT_MS });
    return stop();
  }

  /** From where in `samples` on `part` sounds, by comparing the waves. */
  function findPart(samples: Float32Array, part: Float32Array): number {
    let best = 0;
    let smallest = Infinity;
    for (let at = 0; at + part.length <= samples.length; at++) {
      let difference = 0;
      for (let i = 0; i < part.length && difference < smallest; i++) {
        difference += Math.abs(samples[at + i] - part[i]);
      }
      if (difference < smallest) [best, smallest] = [at, difference];
    }
    return best;
  }

  for (const [name, track, positions] of [
    ['as recorded', {}, [0, 0.4, 2.8]],
    ['at another pitch', { pitchSemitones: -2 }, [0, 2.8]],
    ['with echo', { effects: { ...dry, echo: 60 } }, [0]],
  ] as const) {
    for (const position of positions) {
      test(`played and exported alike ${name}, from ${position} s @webkit`, async ({
        page,
      }) => {
        test.setTimeout(60_000);
        await open(page, RECORDING, { ...track, clips: CLIPS });
        const wav = await exportMix(page);
        const played = await recordFrom(page, position);

        const { sampleRate } = wav;
        expect(played.sampleRate).toBe(sampleRate);
        const [exported] = wav.channels;
        // Where one tone changes to the next, which is there only once.
        const CHANGE_S = 3.6;
        const change = cut(
          exported,
          sampleRate,
          CHANGE_S - 0.1,
          CHANGE_S + 0.1,
        );
        const songBegin =
          findPart(played.samples, change) -
          Math.round((CHANGE_S - 0.1) * sampleRate);
        // Playback starts on a tick of the transport, up to 3 ms off.
        const from = Math.round((position + 0.005) * sampleRate);
        const to = Math.round(CLIPS_END_S * sampleRate);
        const live = played.samples.subarray(songBegin + from, songBegin + to);
        expect(
          getLargestDifference(exported.subarray(from, to), live),
        ).toBeLessThan(ALIKE);

        const semitones = 'pitchSemitones' in track ? track.pitchSemitones : 0;
        const tones = TONES_HZ.map((hz) => hz * 2 ** (semitones / 12));
        const trace = traceTones(exported, sampleRate, tones);
        for (const [time, tone] of [
          [0.5, 2],
          [1.5, 0],
          [3.2, 1],
          [4.2, 3],
        ]) {
          const { frequencyHz, level } = trace[Math.round(time / 0.01)];
          expect(frequencyHz).toBe(tones[tone]);
          expect(level).toBeGreaterThan(AUDIBLE);
        }
      });
    }
  }

  test('levels, fades and the pause are as asked for, and the echo rings on', async ({
    page,
  }) => {
    await open(page, RECORDING, { clips: CLIPS });
    const getLevel = (
      { channels, sampleRate }: WavFile,
      at: number,
      hz: number,
    ) =>
      getLevelAt(
        cut(channels[0], sampleRate, at - 0.01, at + 0.01),
        sampleRate,
        hz,
      );
    const wav = await exportMix(page);
    const full = getLevel(wav, 0.5, 1500);
    const relativeDb = (at: number, hz: number) =>
      db(getLevel(wav, at, hz) / full);
    expect(relativeDb(1.5, 500)).toBeCloseTo(-6, 1);
    expect(relativeDb(2.8, 1000)).toBeCloseTo(db(0.5), 1);
    expect(relativeDb(3.2, 1000)).toBeCloseTo(0, 1);
    expect(relativeDb(3.5, 1000)).toBeCloseTo(db(0.5), 1);
    expect(relativeDb(4, 2000)).toBeCloseTo(3, 1);
    const pause = cut(wav.channels[0], wav.sampleRate, 2 + EDGE_S, 2.5);
    expect(getPeak(pause)).toBe(0);
    // It ends with the last clip, not with the recording.
    const seconds = wav.channels[0].length / wav.sampleRate;
    expect(seconds).toBeGreaterThanOrEqual(CLIPS_END_S);
    expect(seconds).toBeLessThan(CLIPS_END_S + 2 * EDGE_S);

    await page.evaluate((trackId) => {
      window.__mawimbi!.project!.edit([
        ['SET_TRACK_EFFECT', { trackId, effectId: 'echo', amount: 60 }],
      ]);
    }, TRACK);
    const echoing = await exportMix(page);
    expect(getLevel(echoing, CLIPS_END_S + 0.1, 2000)).toBeGreaterThan(AUDIBLE);
  });

  /** The length of the song, which is how far one can scroll. */
  const getSongSeconds = (page: Page) =>
    page
      .locator('.scrubber__phantom')
      .evaluate(
        (el, zoom) => (el.scrollWidth - el.clientWidth) / zoom,
        DEFAULT_ZOOM,
      );

  /** Removes the second tone, and moves the last one four seconds back. */
  const EDITED = [clip(0, 0, 2), clip(4, 4, 2), clip(10, 6, 2)];
  const EDITED_END_S = 12;

  test('the picture shows a piece where it is heard', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, RECORDING);
    await waitForRibbons(page);
    await waitForBackgroundAnalysis(page, TRACK);
    // The beam is brightest where it strikes the ribbon.
    const strikeAt = async (time: number) => {
      const picture = await pictureAt(page, time);
      const beam = beamX(picture);
      const profile = rowProfile(picture, beam - 1, beam + 1);
      return { height: centreOf(profile), light: Math.max(...profile) };
    };
    expectNotEmpty(await pictureAt(page, 1));
    const [first, second, third, last] = [
      await strikeAt(1),
      await strikeAt(3),
      await strikeAt(5),
      await strikeAt(7),
    ];
    expect(first.height - second.height).toBeGreaterThan(10);
    expect(third.height - last.height).toBeGreaterThan(4);

    const readFrames = async () => (await readStage(page)).layers[0].frames;
    const uncut = await readFrames();
    await setClips(page, EDITED);
    await expect.poll(readFrames).toBeGreaterThan(uncut);
    const TOLERANCE_PX = 2;
    for (const [time, before] of [
      [1, first],
      [5, third],
      [11, last],
    ] as const) {
      const { height, light } = await strikeAt(time);
      expect(Math.abs(height - before.height)).toBeLessThan(TOLERANCE_PX);
      expect(light / before.light).toBeGreaterThan(0.9);
    }
    // One that was removed, and where the last one was before.
    for (const time of [3, 7]) {
      expect((await strikeAt(time)).light).toBeLessThan(second.light / 2);
    }

    await undo(page);
    await expect.poll(readFrames).toBe(uncut);
    expect((await strikeAt(3)).height).toBeCloseTo(second.height, 0);
  });

  test('the song ends with its last piece, and takes the playhead along', async ({
    page,
  }) => {
    await open(page, RECORDING);
    await expect.poll(() => getSongSeconds(page)).toBeCloseTo(SECONDS, 1);
    await setClips(page, EDITED);
    await expect.poll(() => getSongSeconds(page)).toBeCloseTo(EDITED_END_S, 1);

    await pictureAt(page, 11);
    await setClips(page, EDITED.slice(0, 1));
    await expect.poll(() => getSongSeconds(page)).toBeCloseTo(2, 1);
    expect(await getEngineTime(page)).toBeCloseTo(2, 2);
    await expect
      .poll(async () => (await readStage(page)).time)
      .toBeCloseTo(2, 2);

    // Also while it plays.
    await setClips(page, EDITED);
    await seekTo(page, 5);
    await play(page);
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(5.3);
    await setClips(page, EDITED.slice(0, 1));
    await expect(page.getByTitle('Play')).toBeVisible();
    expect(await getEngineTime(page)).toBeLessThan(2.2);
  });

  test('the lyrics follow, and a tap goes to where a word is heard', async ({
    page,
  }) => {
    // Not yet vocal, or its lyrics would be looked for before they are stored.
    await open(page, RECORDING, { instrument: 'guitar', clips: EDITED });
    await page.evaluate(async (trackId) => {
      const modulePath = '/src/features/storage/ProjectStorageService.ts';
      const storage: typeof import('../src/features/storage/ProjectStorageService') =
        await import(/* @vite-ignore */ modulePath);
      const words = ['one', 'two', 'three', 'four'].map((text, i) => ({
        text,
        start: i * 2 + 0.5,
        end: i * 2 + 1.5,
      }));
      await storage.saveTranscription({
        trackId,
        language: 'en',
        segments: [{ text: 'one two three four', start: 0, end: 8, words }],
      });
      window.__mawimbi!.project!.edit([
        ['CHOOSE_INSTRUMENT', { trackId, instrument: 'vocals' }],
      ]);
    }, TRACK);
    await page.getByTitle('Lyrics').click();
    const words = page.locator('.lyrics-bottom-sheet__word');
    await expect(words).toHaveText([/one/, /three/, /four/]);
    await words.last().click();
    expect(await getEngineTime(page)).toBeCloseTo(10.5, 2);
    await expect(page.locator('.lyrics-bottom-sheet__word--active')).toHaveText(
      /four/,
    );
    // With the keyboard as well.
    await page.keyboard.press('ArrowLeft');
    await expect(words.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.lyrics-bottom-sheet__word--active')).toHaveText(
      /three/,
    );
  });

  const LONG_TONE: WavSegment[] = [
    { kind: 'tone', seconds: 30, frequencyHz: 500 },
  ];

  const getWindowLevels = (samples: Float32Array, sampleRate: number) => {
    // Whole cycles of the tone, so that they all have the same level.
    const size = Math.round(0.01 * sampleRate);
    return Array.from({ length: Math.floor(samples.length / size) }, (_, i) =>
      getRms(samples.subarray(i * size, (i + 1) * size)),
    );
  };

  test('an edit while playing leaves no gap and no jump @webkit', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const uncut = [clip(0, 0, 20), clip(22, 22, 5)];
    await open(page, LONG_TONE, { clips: uncut });
    await play(page);
    await expect.poll(() => getOutputLevel(page, 500)).toBeGreaterThan(0.05);
    const stop = await recordOutput(page);
    // A later clip is moved, the one that plays is made shorter, split, and
    // then goes on from elsewhere, where the tone is the same.
    for (const clips of [
      [clip(0, 0, 20), clip(24, 22, 5)],
      [clip(0, 0, 18)],
      [clip(0, 0, 9), clip(9, 9, 9)],
      [clip(0, 2, 18)],
      null,
    ]) {
      expect(await setClips(page, clips)).toEqual({ ok: true, changed: true });
      const after = (await getEngineTime(page)) + 0.3;
      await expect.poll(() => getEngineTime(page)).toBeGreaterThan(after);
    }
    const { samples, sampleRate } = await stop();
    const levels = getWindowLevels(samples, sampleRate);
    expect(levels.length).toBeGreaterThan(100);
    const usual = levels.toSorted((a, b) => a - b)[levels.length >> 1];
    expect(db(Math.min(...levels) / usual)).toBeGreaterThan(-0.5);
    expect(db(Math.max(...levels) / usual)).toBeLessThan(0.5);
  });

  test('what is removed while it plays is silent at once', async ({ page }) => {
    await open(page, LONG_TONE);
    await play(page);
    await expect.poll(() => getOutputLevel(page, 500)).toBeGreaterThan(0.05);
    // With nothing left, the song would be over and playback would stop.
    const later = clip(20, 20, 10);
    const ms = await page.evaluate(
      async ({ trackId, clips }) => {
        const { mix } = window.__listeners!.find(
          ({ mix }) => mix.context.state === 'running',
        )!;
        const samples = new Float32Array(mix.fftSize);
        const readSilenceAtEnd = () => {
          mix.getFloatTimeDomainData(samples);
          const lastSound = samples.findLastIndex((sample) => sample !== 0);
          return (samples.length - 1 - lastSound) / mix.context.sampleRate;
        };
        // The clock of the sound, not that of a page that may be busy.
        const begin = mix.context.currentTime;
        window.__mawimbi!.project!.edit([
          ['SET_TRACK_CLIPS', { trackId, clips }],
        ]);
        // More than a crossing of zero. How often this gets to look does not
        // matter, as the silence that has passed is subtracted.
        let silence = 0;
        while (silence < 0.01) {
          await new Promise((resolve) => setTimeout(resolve));
          silence = readSilenceAtEnd();
        }
        return (mix.context.currentTime - silence - begin) * 1000;
      },
      { trackId: TRACK, clips: [later] },
    );
    expect(ms).toBeLessThan(100);

    await undo(page);
    await expect.poll(() => getOutputLevel(page, 500)).toBeGreaterThan(0.05);
  });

  test('it sounds the same after undo, redo and a reload', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, RECORDING);
    const original = await exportMix(page);
    await setClips(page, CLIPS.slice(0, 2));
    const first = await exportMix(page);
    await setClips(page, CLIPS);
    const second = await exportMix(page);
    expect(second.channels[0].length).toBeGreaterThan(first.channels[0].length);

    await undo(page);
    expect(await exportMix(page)).toEqual(first);
    await undo(page);
    expect(await exportMix(page)).toEqual(original);
    await redo(page);
    await redo(page);
    expect(await exportMix(page)).toEqual(second);

    await page.reload();
    await expectTracks(page, 1);
    expect(await exportMix(page)).toEqual(second);
  });

  test('a cut track is itself again after its deletion is undone', async ({
    page,
  }) => {
    await open(page, LONG_TONE, { clips: [clip(0, 0, 1), clip(5, 5, 20)] });
    await page.evaluate((trackId) => {
      const { edit, undo } = window.__mawimbi!.project!;
      edit([['DELETE_TRACK', { trackId }]]);
      return new Promise<void>((resolve) =>
        setTimeout(() => {
          undo();
          resolve();
        }, 100),
      );
    }, TRACK);
    await expectTracks(page, 1);
    await seekTo(page, 2);
    await play(page);
    await expect.poll(() => getEngineTime(page)).toBeGreaterThan(3);
    expect(await getOutputLevel(page, 500)).toBeLessThan(0.0001);
    await expect
      .poll(() => getOutputLevel(page, 500), { timeout: TIMEOUT_MS })
      .toBeGreaterThan(0.05);
  });

  test('100 edits need no further memory for sound', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const made: number[] = [];
      Object.assign(window, { __buffers: made });
      const { createBuffer } = BaseAudioContext.prototype;
      BaseAudioContext.prototype.createBuffer = function (...args) {
        made.push(args[1] / args[2]);
        return createBuffer.apply(this, args);
      };
      window.AudioBuffer = new Proxy(AudioBuffer, {
        construct(target, [options]) {
          made.push(options.length / options.sampleRate);
          return new target(options);
        },
      });
    });
    const takeLarge = (seconds: number) =>
      page.evaluate(
        (min) =>
          (window as unknown as { __buffers: number[] }).__buffers
            .splice(0)
            .filter((length) => length >= min),
        seconds,
      );
    await open(page, RECORDING);
    await waitForBackgroundAnalysis(page, TRACK);
    await play(page);
    await takeLarge(0);

    for (let i = 0; i < 100; i++) {
      const at = 1 + (i % 50) / 10;
      const { ok } = await setClips(page, [
        clip(0, 0, at),
        clip(at + 0.5, at, SECONDS - at),
      ]);
      expect(ok).toBe(true);
    }
    await exportMix(page);
    expect(await takeLarge(SECONDS / 2)).toEqual([]);

    // The count does see a sound that is made.
    await page.evaluate((trackId) => {
      window.__mawimbi!.project!.edit([
        ['SET_TRACK_PITCH', { trackId, semitones: 1 }],
      ]);
      return window.__mawimbi!.project!.exportMix();
    }, TRACK);
    expect((await takeLarge(SECONDS / 2)).length).toBeGreaterThan(0);
  });

  test('2,000 pieces play without a gap', async ({ page }) => {
    test.setTimeout(120_000);
    // It takes 12 s on a free machine, and up to 27 s in CI.
    const MAX_EXPORT_MS = 45_000;
    const PIECE_S = 0.05;
    // Slightly different levels, or they would be played as one.
    const clips = Array.from({ length: 2000 }, (_, i) =>
      clip(i * PIECE_S, i * PIECE_S, PIECE_S, { gainDb: (i % 2) / 100 }),
    );
    await open(page, [{ kind: 'tone', seconds: 100, frequencyHz: 500 }], {
      clips,
    });
    await play(page);
    await expect.poll(() => getOutputLevel(page, 500)).toBeGreaterThan(0.05);
    const stop = await recordOutput(page);
    const wallStart = Date.now();
    const from = await getEngineTime(page);
    // Longer than what is scheduled at the press of Play.
    await expect
      .poll(() => getEngineTime(page), { timeout: TIMEOUT_MS })
      .toBeGreaterThan(from + 8);
    const played = (await getEngineTime(page)) - from;
    // Too many at once hold up the clock of the sound itself.
    expect(played / ((Date.now() - wallStart) / 1000)).toBeGreaterThan(0.95);
    const { samples, sampleRate } = await stop();
    const levels = getWindowLevels(samples, sampleRate);
    expect(db(Math.max(...levels) / Math.min(...levels))).toBeLessThan(0.5);

    // It took minutes when all of them were started at once.
    const exportStart = Date.now();
    const { channels, sampleRate: rate } = await exportMix(page);
    expect(Date.now() - exportStart).toBeLessThan(MAX_EXPORT_MS);
    const exported = getWindowLevels(channels[0], rate);
    expect(db(Math.max(...exported) / Math.min(...exported))).toBeLessThan(0.5);
  });
});
