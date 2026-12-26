/**
 * Plays CQT frames into the page as the microphone's worklet would post them.
 * Headless browsers in some sandboxes render no worklet audio at all, and a
 * check of the picture needs to know what was sung.
 */
import type { Page } from '@playwright/test';
import { analyseCQTMagnitudes } from '../../src/features/spectrogram/CQTAnalyser';

const PARTIALS = [1, 0.5, 0.25, 0.12];
const LEVEL = 0.2;
const HOP_MS = 25;

type LiveWindow = Window & {
  __sing?: (magnitudes: number[]) => void;
};

/** Must run before the page loads. The worklet's own frames are dropped. */
export async function installLiveMagnitudes(page: Page): Promise<void> {
  await page.addInitScript((hopMs) => {
    type Handler = (event: { data: unknown }) => void;
    let deliver: Handler | null = null;
    let voice: number[] = [];
    let frame = 0;
    let startedAt = 0;

    (window as LiveWindow).__sing = (magnitudes) => {
      voice = magnitudes;
    };

    const Native = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends Native {
      constructor(context: BaseAudioContext, name: string) {
        super(context, name);
        if (name !== 'analysis-processor') return;
        const { port } = this;
        const post = port.postMessage.bind(port);
        let handler: Handler | null = null;
        port.addEventListener('message', (event) => {
          if (event.data.type !== 'cqtMagnitudes') handler?.(event);
        });
        port.start();
        Object.defineProperty(port, 'onmessage', {
          set: (next: Handler) => {
            handler = next;
          },
        });
        port.postMessage = (message: unknown, transfer?: unknown) => {
          const { cqtMagnitudes } = message as { cqtMagnitudes?: boolean };
          if (cqtMagnitudes) {
            deliver = handler;
            frame = 0;
            startedAt = performance.now();
          }
          post(message, transfer as Transferable[]);
        };
      }
    } as typeof AudioWorkletNode;

    setInterval(() => {
      const due = Math.floor((performance.now() - startedAt) / hopMs);
      while (deliver && voice.length > 0 && frame < due) {
        const magnitudes = Float32Array.from(voice);
        deliver({ data: { type: 'cqtMagnitudes', frame, magnitudes } });
        frame++;
      }
    }, hopMs);
  }, HOP_MS);
}

/** Holds this note, or silence, until told otherwise. */
export async function sing(page: Page, midi: number | null): Promise<void> {
  const sampleRate = await page.evaluate(
    () =>
      (window as unknown as { __audioContexts: AudioContext[] })
        .__audioContexts[0].sampleRate,
  );
  await page.evaluate(
    (magnitudes) => (window as LiveWindow).__sing!(magnitudes),
    steadyTone(midi, sampleRate),
  );
}

function steadyTone(midi: number | null, sampleRate: number): number[] {
  const hz = midi === null ? 0 : 440 * 2 ** ((midi - 69) / 12);
  const signal = Float32Array.from({ length: sampleRate / 2 }, (_, i) =>
    PARTIALS.reduce(
      (sum, level, h) =>
        sum +
        LEVEL * level * Math.sin((2 * Math.PI * hz * (h + 1) * i) / sampleRate),
      0,
    ),
  );
  const frames: number[][] = [];
  analyseCQTMagnitudes([signal], sampleRate, signal.length, (magnitudes) =>
    frames.push([...magnitudes]),
  );
  return frames[Math.floor(frames.length / 2)];
}
