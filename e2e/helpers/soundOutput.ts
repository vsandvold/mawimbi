/**
 * Measures what the app sends to the speakers. The state of the app cannot
 * show a track that it has forgotten but that still plays; the sound can.
 */
import type { Page } from '@playwright/test';
import { getLevelAt } from './measureSound';

/** `mix` is both sides together, half of each. */
type Tap = 'mix' | 'left' | 'right';
type Listener = Record<Tap, AnalyserNode>;

declare global {
  interface Window {
    __listeners?: Listener[];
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
          const [mix, left, right] = [0, 1, 2].map(() => {
            const analyser = this.context.createAnalyser();
            analyser.fftSize = 8192;
            return analyser;
          });
          connect.call(bothSides, mix);
          connect.call(bothSides, splitter);
          connect.call(splitter, left, 0);
          connect.call(splitter, right, 1);
          input = bothSides;
          listeners.push({ mix, left, right });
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
