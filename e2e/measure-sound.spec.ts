import { readFileSync } from 'fs';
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
  getPeak,
  getRms,
  getTuningCents,
} from './helpers/measureSound';
import {
  getOutputLevel,
  getOutputLevelBySide,
  listenToOutput,
} from './helpers/soundOutput';
import { catchWavDownload, decodeWav, readWavFile } from './helpers/wavFile';

/**
 * The tools that the sound tests of spec 011 measure with, each checked with
 * a sound whose level, tuning and start are known.
 */

const LEFT_HZ = 440;
const RIGHT_HZ = 660;
const QUIET_LEVEL = 0.05;
const LOUD_LEVEL = 0.9;
const SILENT = 0.001;

function readMono(segments: WavSegment[]) {
  const { channels, sampleRate } = readWavFile(makeWavFixture(segments));
  return { samples: channels[0], sampleRate };
}

test.describe('sound in memory', () => {
  test('level: a quiet tone among louder ones', () => {
    const quiet = readMono([{ kind: 'tone', seconds: 1, level: QUIET_LEVEL }]);
    const loud = readMono([
      { kind: 'tone', seconds: 1, frequencyHz: RIGHT_HZ, level: LOUD_LEVEL },
    ]);
    const both = quiet.samples.map((sample, i) => sample + loud.samples[i]);

    expect(getLevelAt(both, quiet.sampleRate, 440)).toBeCloseTo(QUIET_LEVEL, 3);
    expect(getLevelAt(both, quiet.sampleRate, RIGHT_HZ)).toBeCloseTo(
      LOUD_LEVEL,
      3,
    );
    expect(getLevelAt(both, quiet.sampleRate, 550)).toBeLessThan(SILENT);
  });

  test('tuning: in cents, high and low', () => {
    for (const expectedHz of [110, 440, 1000]) {
      for (const cents of [-120, -100, -7, 0, 3, 50, 120]) {
        const { samples, sampleRate } = readMono([
          {
            kind: 'tone',
            seconds: 2,
            frequencyHz: expectedHz * 2 ** (cents / 1200),
          },
        ]);
        const measured = getTuningCents(samples, sampleRate, expectedHz);
        expect(Math.abs(measured - cents)).toBeLessThan(0.5);
      }
    }
  });

  test('tuning: says so when the tone is somewhere else, or missing', () => {
    const octaveUp = readMono([{ kind: 'tone', seconds: 1, frequencyHz: 880 }]);
    const silence = readMono([{ kind: 'silence', seconds: 1 }]);
    for (const { samples, sampleRate } of [octaveUp, silence]) {
      expect(() => getTuningCents(samples, sampleRate, 440)).toThrow('no tone');
    }
  });

  test('onsets: clicks, a tone, and silence', () => {
    const { samples, sampleRate } = readMono([
      { kind: 'silence', seconds: 0.25 },
      { kind: 'burst', seconds: 0.03 },
      { kind: 'silence', seconds: 0.47 },
      { kind: 'burst', seconds: 0.03 },
      { kind: 'silence', seconds: 0.22 },
      { kind: 'tone', seconds: 0.5, frequencyHz: 110 },
    ]);
    const onsets = getOnsetTimes(samples, sampleRate);
    expect(onsets).toHaveLength(3);
    [0.25, 0.75, 1].forEach((time, i) => {
      expect(Math.abs(onsets[i] - time)).toBeLessThan(0.002);
    });

    const silence = readMono([{ kind: 'silence', seconds: 1 }]);
    expect(getOnsetTimes(silence.samples, sampleRate)).toEqual([]);
  });

  test('a tone that is loud from time zero', () => {
    const { samples, sampleRate } = readMono([
      { kind: 'tone', seconds: 1, level: LOUD_LEVEL },
    ]);
    const start = cut(samples, sampleRate, 0, 0.02);
    expect(getOnsetTimes(samples, sampleRate)).toEqual([0]);
    expect(getPeak(start)).toBeCloseTo(LOUD_LEVEL, 2);
    expect(getRms(start) / getRms(samples)).toBeCloseTo(1, 1);
  });
});

test.describe('WAV files', () => {
  const stereo = () =>
    makeStereoWavFixture({
      left: [{ kind: 'tone', seconds: 1, frequencyHz: LEFT_HZ }],
      right: [{ kind: 'tone', seconds: 1, frequencyHz: RIGHT_HZ }],
    });

  test('a downloaded file is caught and read, side by side', async ({
    page,
  }) => {
    await page.goto('/');
    const base64 = readFileSync(stereo()).toString('base64');
    const { fileName, wav } = await catchWavDownload(page, () =>
      page.evaluate((data) => {
        const link = document.createElement('a');
        link.href = `data:audio/wav;base64,${data}`;
        link.download = 'My song.wav';
        link.click();
      }, base64),
    );

    expect(fileName).toBe('My song.wav');
    expect(wav.sampleRate).toBe(44100);
    expect(wav.channels.map(({ length }) => length)).toEqual([44100, 44100]);
    const [left, right] = wav.channels;
    expect(getLevelAt(left, wav.sampleRate, LEFT_HZ)).toBeCloseTo(0.5, 3);
    expect(getLevelAt(left, wav.sampleRate, RIGHT_HZ)).toBeLessThan(SILENT);
    expect(getLevelAt(right, wav.sampleRate, RIGHT_HZ)).toBeCloseTo(0.5, 3);
    expect(getLevelAt(right, wav.sampleRate, LEFT_HZ)).toBeLessThan(SILENT);
  });

  test('a broken file is refused', () => {
    const file = readFileSync(stereo());
    const change = (edit: (copy: Buffer) => void) => {
      const copy = Buffer.from(file);
      edit(copy);
      return () => decodeWav(copy);
    };
    expect(change((copy) => copy.write('OGGS', 0))).toThrow('not a WAV');
    expect(change((copy) => copy.writeUInt32LE(0, 4))).toThrow('file size');
    expect(change((copy) => copy.writeUInt16LE(3, 20))).toThrow('16-bit PCM');
    expect(change((copy) => copy.writeUInt16LE(1, 22))).toThrow('contradicts');
    expect(change((copy) => copy.writeUInt32LE(file.length, 40))).toThrow(
      'cut off',
    );
  });
});

test('the live output is measured for each side', async ({ page }) => {
  await listenToOutput(page);
  await page.goto('/');
  // Browsers start sound only after a user has done something.
  await page.getByRole('heading', { name: 'Mawimbi' }).click();
  await page.evaluate(
    async ({ leftHz, rightHz, monoHz }) => {
      const context = new AudioContext();
      const play = (frequency: number, target: AudioNode) => {
        const oscillator = new OscillatorNode(context, { frequency });
        const gain = new GainNode(context, { gain: 0.25 });
        oscillator.connect(gain).connect(target);
        oscillator.start();
      };
      const onSide = (pan: number) => {
        const panner = new StereoPannerNode(context, { pan });
        panner.connect(context.destination);
        return panner;
      };
      play(leftHz, onSide(-1));
      play(rightHz, onSide(1));
      play(monoHz, context.destination);
      await context.resume();
    },
    { leftHz: LEFT_HZ, rightHz: RIGHT_HZ, monoHz: 1000 },
  );

  await expect
    .poll(async () => (await getOutputLevelBySide(page, LEFT_HZ)).left)
    .toBeCloseTo(0.25, 2);
  expect((await getOutputLevelBySide(page, LEFT_HZ)).right).toBeLessThan(
    SILENT,
  );
  const rightTone = await getOutputLevelBySide(page, RIGHT_HZ);
  expect(rightTone.left).toBeLessThan(SILENT);
  expect(rightTone.right).toBeCloseTo(0.25, 2);

  const mono = await getOutputLevelBySide(page, 1000);
  expect(mono.left).toBeCloseTo(0.25, 2);
  expect(mono.right).toBeCloseTo(0.25, 2);
  // Both sides together: half of what is on one side only.
  expect(await getOutputLevel(page, 1000)).toBeCloseTo(0.25, 2);
  expect(await getOutputLevel(page, LEFT_HZ)).toBeCloseTo(0.125, 2);
});
