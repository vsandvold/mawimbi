/**
 * Renders clips with the code that the app plays and exports them with, on a
 * recording that is made in the page. For sound that has to be exact: an
 * exported file is rounded to 16 bits, and a saved one is as well.
 */
import type { Page } from '@playwright/test';
import type { Clip } from '../../src/features/tracks/clips';

export type RenderClipsOptions = {
  sampleRate: number;
  /** Of the recording. */
  seconds: number;
  /** A tone, or noise without it. */
  frequencyHz?: number;
  clips: Clip[];
  /** Where in the song to begin. */
  position?: number;
};

/** The recording and what is played of it, one channel each. */
export async function renderClips(
  page: Page,
  options: RenderClipsOptions,
): Promise<{ recording: Float32Array; played: Float32Array }> {
  return page.evaluate(
    async ({ sampleRate, seconds, frequencyHz, clips, position = 0 }) => {
      const modulePath = '/src/features/tracks/playClips.ts';
      const {
        playClips,
      }: typeof import('../../src/features/tracks/playClips') = await import(
        /* @vite-ignore */ modulePath
      );
      // The one that the app has. Importing it by name gives another.
      const source = await (await fetch(modulePath)).text();
      const toneUrl = /from "([^"]*\/tone\.js[^"]*)"/.exec(source)![1];
      const Tone: typeof import('tone') = await import(
        /* @vite-ignore */ toneUrl
      );

      const recording = new AudioBuffer({
        length: Math.round(seconds * sampleRate),
        sampleRate,
      });
      const samples = recording.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = frequencyHz
          ? 0.5 * Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate)
          : Math.random() - 0.5;
      }

      const end = Math.max(...clips.map((clip) => clip.start + clip.length));
      const native = new OfflineAudioContext(
        1,
        Math.ceil((end - position + 0.1) * sampleRate),
        sampleRate,
      );
      const context = new Tone.OfflineContext(native);
      const output = new Tone.Gain({ context }).connect(context.destination);
      const sound = { recording, pieces: new Map() };
      playClips(context, sound, clips, output, position, 0).schedule(
        0,
        Infinity,
      );
      const rendered = (await context.render(false)).getChannelData(0);
      return { recording: samples, played: rendered };
    },
    options,
  );
}
