/**
 * Measures what the app sends to the speakers. The state of the app cannot
 * show a track that it has forgotten but that still plays; the sound can.
 */
import type { Page } from '@playwright/test';
import { getLevelAt } from './measureSound';

/** `mix` is both sides together, half of each, and `apart` half of what differs. */
type Tap = 'mix' | 'left' | 'right' | 'apart';
type Listener = Record<Tap, AnalyserNode>;

declare global {
  interface Window {
    __listeners?: Listener[];
    __takeRecording?: () => Promise<{ samples: string; sampleRate: number }>;
  }
}

/** Call before the first `goto`: it listens to all that reaches an output. */
export async function listenToOutput(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listeners: Listener[] = (window.__listeners = []);
    const byContext = new Map<BaseAudioContext, AudioNode>();
    const connect = AudioNode.prototype.connect as (
      this: AudioNode,
      ...args: unknown[]
    ) => AudioNode;
    AudioNode.prototype.connect = function (
      this: AudioNode,
      ...args: unknown[]
    ) {
      if (
        args[0] instanceof AudioDestinationNode &&
        this.context instanceof AudioContext
      ) {
        let input = byContext.get(this.context);
        if (!input) {
          // A splitter alone would put a mono sound on the left only.
          const bothSides = this.context.createGain();
          bothSides.channelCount = 2;
          bothSides.channelCountMode = 'explicit';
          const splitter = this.context.createChannelSplitter(2);
          const [mix, left, right, apart] = [0, 1, 2, 3].map(() => {
            const analyser = this.context.createAnalyser();
            analyser.fftSize = 8192;
            return analyser;
          });
          connect.call(bothSides, mix);
          connect.call(bothSides, splitter);
          connect.call(splitter, left, 0);
          connect.call(splitter, right, 1);
          const halfLeft = this.context.createGain();
          const minusHalfRight = this.context.createGain();
          halfLeft.gain.value = 0.5;
          minusHalfRight.gain.value = -0.5;
          connect.call(splitter, halfLeft, 0);
          connect.call(splitter, minusHalfRight, 1);
          connect.call(halfLeft, apart);
          connect.call(minusHalfRight, apart);
          input = bothSides;
          listeners.push({ mix, left, right, apart });
          byContext.set(this.context, input);
        }
        connect.call(this, input);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}

/** Amplitude of one frequency in the last fifth of a second of output. */
export async function getOutputLevel(
  page: Page,
  frequencyHz: number,
): Promise<number> {
  return measureTap(page, 'mix', frequencyHz);
}

/** The same for each side. A mono sound has the same level on both. */
export async function getOutputLevelBySide(
  page: Page,
  frequencyHz: number,
): Promise<{ left: number; right: number }> {
  const [left, right] = await Promise.all([
    measureTap(page, 'left', frequencyHz),
    measureTap(page, 'right', frequencyHz),
  ]);
  return { left, right };
}

/**
 * Loudness of what differs between the sides, relative to what is alike. The
 * difference is taken in the sound itself. Two analysers that are read one
 * after the other hold different moments when the machine is busy, and then a
 * mono sound looked wide.
 */
export async function getOutputWidth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const { mix, apart } = window.__listeners!.find(
      ({ mix }) => mix.context.state === 'running',
    )!;
    const [loudnessApart, loudnessAlike] = [apart, mix].map((analyser) => {
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      return Math.hypot(...samples);
    });
    return loudnessApart / loudnessAlike;
  });
}

export type Recording = { samples: Float32Array; sampleRate: number };

/**
 * Records the output without a gap until the returned function is called. The
 * levels above are snapshots, and a short silence can fall between two. Play
 * something first: until then there is no running output.
 */
export async function recordOutput(
  page: Page,
): Promise<() => Promise<Recording>> {
  // On a slow machine the output starts well after the press of Play.
  await page.waitForFunction(() =>
    window.__listeners?.some(({ mix }) => mix.context.state === 'running'),
  );
  await page.evaluate(async () => {
    // Tone makes a context of its own at first, which never runs.
    const { mix } = window.__listeners!.find(
      ({ mix }) => mix.context.state === 'running',
    )!;
    const context = mix.context as AudioContext;
    const module = `registerProcessor('e2e-recorder', class extends AudioWorkletProcessor {
      process([[samples]]) {
        this.port.postMessage({
          endFrame: currentFrame + 128,
          samples: samples ? samples.slice() : new Float32Array(128),
        });
        return true;
      }
    })`;
    const url = URL.createObjectURL(
      new Blob([module], { type: 'text/javascript' }),
    );
    // A second recording finds it registered.
    await context.audioWorklet.addModule(url).catch(() => {});
    const recorder = new AudioWorkletNode(context, 'e2e-recorder', {
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    const chunks: Float32Array[] = [];
    let recordedFrames = 0;
    let onChunk = () => {};
    recorder.port.onmessage = ({ data }) => {
      chunks.push(data.samples);
      recordedFrames = data.endFrame;
      onChunk();
    };
    // On a busy machine the sound is complete, but reaches the page up to
    // seconds later. Taken at once, the recording lacks its end.
    const waitForAllUntilNow = () => {
      const now = context.currentTime * context.sampleRate;
      return new Promise<void>((resolve) => {
        onChunk = () => {
          if (recordedFrames >= now) resolve();
        };
        onChunk();
      });
    };
    mix.connect(recorder);
    // Silent, but without an output it would not be asked to work.
    recorder.connect(context.destination);
    window.__takeRecording = async () => {
      await waitForAllUntilNow();
      if (chunks.length === 0) throw new Error('nothing was recorded');
      recorder.port.onmessage = null;
      mix.disconnect(recorder);
      recorder.disconnect();
      const samples = new Float32Array(chunks.length * 128);
      chunks.forEach((chunk, i) => samples.set(chunk, i * 128));
      const bytes = new Uint8Array(samples.buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return { samples: btoa(binary), sampleRate: context.sampleRate };
    };
  });
  return async () => {
    const { samples, sampleRate } = await page.evaluate(() =>
      window.__takeRecording!(),
    );
    const bytes = Uint8Array.from(Buffer.from(samples, 'base64'));
    return { samples: new Float32Array(bytes.buffer), sampleRate };
  };
}

async function measureTap(
  page: Page,
  tap: Tap,
  frequencyHz: number,
): Promise<number> {
  const heard = await page.evaluate((name) => {
    if (!window.__listeners?.length) throw new Error('nothing to listen to');
    return window.__listeners.map((listener) => {
      const analyser = listener[name];
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      return { samples, sampleRate: analyser.context.sampleRate };
    });
  }, tap);
  return Math.max(
    ...heard.map(({ samples, sampleRate }) =>
      getLevelAt(samples, sampleRate, frequencyHz),
    ),
  );
}
