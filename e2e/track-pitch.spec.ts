import {
  expect,
  makeStereoWavFixture,
  makeWavFixture,
  test,
  type WavSegment,
} from './fixtures';
import {
  cut,
  getLevelAt,
  getOnsetTimes,
  getRms,
  getTuningCents,
} from './helpers/measureSound';
import { readWavFile, type WavFile } from './helpers/wavFile';
import type { Page } from '@playwright/test';

/**
 * The real pitch library, before any code of the app uses it: is the result
 * in tune, on time, as long as the original, and are the sides kept apart?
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

/**
 * The library fades in what starts at time zero, for about 30 ms. Silence in
 * front takes the fade, and is cut off again.
 */
const LEAD_IN_S = 0.2;

function shiftPitch(
  page: Page,
  { channels, sampleRate }: WavFile,
  semitones: number,
): Promise<Float32Array[]> {
  return page.evaluate(
    async ({ channels, sampleRate, semitones, leadInSeconds }) => {
      // The path keeps the dev server from bundling the library on demand,
      // which would reload the page.
      const libraryPath =
        '/node_modules/signalsmith-stretch/SignalsmithStretch.mjs';
      const { default: SignalsmithStretch } = await import(libraryPath);

      const leadIn = Math.round(leadInSeconds * sampleRate);
      const length = leadIn + channels[0].length;
      const context = new OfflineAudioContext(
        channels.length,
        length,
        sampleRate,
      );
      const stretch = await SignalsmithStretch(context, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [channels.length],
      });
      await stretch.addBuffers(
        channels.map((samples) => {
          const padded = new Float32Array(length);
          padded.set(samples, leadIn);
          return padded;
        }),
      );
      await stretch.schedule({
        active: true,
        input: 0,
        output: 0,
        rate: 1,
        semitones,
      });
      stretch.connect(context.destination);
      const rendered = await context.startRendering();
      return channels.map((_, channel) =>
        rendered.getChannelData(channel).slice(leadIn),
      );
    },
    { channels, sampleRate, semitones, leadInSeconds: LEAD_IN_S },
  );
}

const shiftedHz = (frequencyHz: number, semitones: number) =>
  frequencyHz * 2 ** (semitones / 12);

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
