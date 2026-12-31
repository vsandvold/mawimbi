// Shifts a track in the production build and measures what comes out. The
// pitch library runs in a worker that stands in for the audio worklet it was
// made for, and a bundler can break that: the track then plays at its original
// pitch. Run after `npm run build`.
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const SAMPLE_RATE = 44100;
const SECONDS = 10;
const TONE_HZ = 440;
const OCTAVE_TAPS = 12;
const SHIFTED_HZ = 880;
const MAX_OFF_HZ = 10;
const TIMEOUT_MS = 30_000;

const server = await preview({ preview: { port: 0, open: false } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(TIMEOUT_MS);
  page.on('console', (message) => {
    if (/\[(pitch|pieces)\]/.test(message.text()))
      console.error(message.text());
  });
  await page.route('**/models/**/*.onnx', (route) =>
    route.fulfill({ status: 200, body: '' }),
  );
  await page.addInitScript(listenToOutput);

  await page.goto(new URL('/project/check', server.resolvedUrls.local[0]).href);
  const input = page.locator('.toolbar-sheet input[type="file"]');
  await input.waitFor({ state: 'attached' });
  await input.setInputFiles({
    name: 'tone.wav',
    mimeType: 'audio/wav',
    buffer: createTone(),
  });
  await page.getByTitle('Edit').click();
  // It opens with the mix. The track is the next one.
  await page.getByTitle('Track below').click();
  const zoomOut = page.getByTitle('Zoom out');
  while (await zoomOut.isEnabled()) await zoomOut.click();
  await page.getByRole('button', { name: 'Pitch' }).click();
  const pitch = page.getByRole('slider', { name: 'Pitch' });
  await pitch.focus();
  for (let i = 0; i < OCTAVE_TAPS; i++) await page.keyboard.press('ArrowRight');
  await page.getByTitle('Play').click();
  await page.waitForFunction(
    ([expectedHz, maxOffHz]) =>
      Math.abs(window.__getLoudestHz() - expectedHz) < maxOffHz,
    [SHIFTED_HZ, MAX_OFF_HZ],
  );
  console.log(`Pitch: ${TONE_HZ} Hz plays at ${SHIFTED_HZ} Hz in the build`);
} catch (error) {
  console.error('The build does not play a shifted track.', error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}

/** Runs in the page. */
function listenToOutput() {
  const analysers = [];
  const { connect } = AudioNode.prototype;
  AudioNode.prototype.connect = function (...args) {
    const isOutput =
      args[0] instanceof AudioDestinationNode &&
      this.context instanceof AudioContext;
    if (isOutput) {
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 16384;
      connect.call(this, analyser);
      analysers.push(analyser);
    }
    return connect.apply(this, args);
  };
  window.__getLoudestHz = () => {
    let loudest = { level: -Infinity, hz: 0 };
    for (const analyser of analysers) {
      const levels = new Float32Array(analyser.frequencyBinCount);
      analyser.getFloatFrequencyData(levels);
      levels.forEach((level, bin) => {
        if (level <= loudest.level) return;
        const hz = (bin * analyser.context.sampleRate) / analyser.fftSize;
        loudest = { level, hz };
      });
    }
    return loudest.hz;
  };
}

/** A mono 16-bit WAV file. */
function createTone() {
  const length = SAMPLE_RATE * SECONDS;
  const file = Buffer.alloc(44 + length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + length * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(SAMPLE_RATE, 24);
  file.writeUInt32LE(SAMPLE_RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const sample = 0.5 * Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE);
    file.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return file;
}
