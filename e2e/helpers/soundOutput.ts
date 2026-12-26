/**
 * Measures what the app sends to the speakers. The state of the app cannot
 * show a track that it has forgotten but that still plays; the sound can.
 */
import type { Page } from '@playwright/test';

type Listener = { analyser: AnalyserNode; samples: Float32Array<ArrayBuffer> };

declare global {
  interface Window {
    __listeners?: Listener[];
  }
}

/** Call before the first `goto`: it listens to all that reaches an output. */
export async function listenToOutput(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listeners: Listener[] = (window.__listeners = []);
    const byContext = new Map<BaseAudioContext, Listener>();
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
        let listener = byContext.get(this.context);
        if (!listener) {
          const analyser = this.context.createAnalyser();
          analyser.fftSize = 8192;
          listener = { analyser, samples: new Float32Array(8192) };
          byContext.set(this.context, listener);
          listeners.push(listener);
        }
        connect.call(this, listener.analyser);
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
  return page.evaluate((frequency) => {
    if (!window.__listeners?.length) throw new Error('nothing to listen to');
    return Math.max(
      ...window.__listeners.map(({ analyser, samples }) => {
        analyser.getFloatTimeDomainData(samples);
        const step = (2 * Math.PI * frequency) / analyser.context.sampleRate;
        let re = 0;
        let im = 0;
        samples.forEach((sample, i) => {
          // A Hann window, so that one tone does not leak into the other.
          const w = 1 - Math.cos((2 * Math.PI * i) / samples.length);
          re += w * sample * Math.cos(step * i);
          im += w * sample * Math.sin(step * i);
        });
        return (2 * Math.hypot(re, im)) / samples.length;
      }),
    );
  }, frequencyHz);
}
