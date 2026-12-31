// KeptRenders — what was rendered of one track, in the storage of the browser,
// so that it sounds right at once when its project is opened again.
//
// Stored with 16 bits, half of what it takes in memory. Whatever goes wrong
// here only costs a new render.

import JobQueue from '../../shared/JobQueue';
import {
  deleteOtherRenders,
  loadRender,
  type RenderKind,
  saveRender,
} from '../storage/RenderStorage';

/** Raise it when the same settings render another sound than before. */
const RENDER_VERSION = 1;
const MAX_INT16 = 32767;
/** Some milliseconds of work on a phone. */
const SAMPLES_BETWEEN_BREAKS = 2 ** 19;

class KeptRenders {
  private readonly stored = {
    track: new Set<string>(),
    part: new Set<string>(),
  };
  // One after the other, so that what was asked for last is what stays.
  private readonly writes = new JobQueue();
  private isClosed = false;

  constructor(
    private readonly trackId: string,
    private readonly original: AudioBuffer,
  ) {}

  /** `null` if it has to be rendered. */
  async load(kind: RenderKind, name: string): Promise<AudioBuffer | null> {
    const key = this.getKey(name);
    try {
      const row = await loadRender(this.trackId, kind, key);
      if (!row) return null;
      const { sampleRate, channelCount, peak } = row;
      const samples = new Int16Array(await row.samples.arrayBuffer());
      const length = samples.length / channelCount;
      const audioBuffer = new AudioBuffer({
        numberOfChannels: channelCount,
        length,
        sampleRate,
      });
      for (let channel = 0; channel < channelCount; channel++) {
        const target = audioBuffer.getChannelData(channel);
        await inSteps(length, (i) => {
          target[i] = (samples[channel * length + i] / MAX_INT16) * peak;
        });
      }
      this.stored[kind].add(key);
      return audioBuffer;
    } catch (error) {
      warn('Could not read what was rendered, rendering it again', error);
      return null;
    }
  }

  /** Stores what is in use now. Everything else of this kind is deleted. */
  keep(kind: RenderKind, renders: ReadonlyMap<string, AudioBuffer>): void {
    const stored = this.stored[kind];
    // Most tracks never render anything.
    if (renders.size === 0 && stored.size === 0) return;
    const used = new Map(
      [...renders].map(([name, sound]) => [this.getKey(name), sound]),
    );
    const isSame =
      used.size === stored.size && [...used.keys()].every((k) => stored.has(k));
    if (isSame) return;
    this.stored[kind] = new Set(used.keys());
    this.writes
      .run(async () => {
        if (this.isClosed) return;
        await deleteOtherRenders(this.trackId, kind, new Set(used.keys()));
        for (const [key, sound] of used) {
          if (!stored.has(key)) await this.save(kind, key, sound);
        }
      })
      .catch((error) => warn('Could not keep what was rendered', error));
  }

  /** The track is gone, and must not leave anything behind. */
  close(): void {
    this.isClosed = true;
  }

  private async save(
    kind: RenderKind,
    key: string,
    sound: AudioBuffer,
  ): Promise<void> {
    const { numberOfChannels, length, sampleRate } = sound;
    const channels = Array.from({ length: numberOfChannels }, (_, channel) =>
      sound.getChannelData(channel),
    );
    // Shifted sound can go beyond 1.
    let peak = 1;
    for (const channel of channels) {
      await inSteps(length, (i) => {
        const level = Math.abs(channel[i]);
        if (level > peak) peak = level;
      });
    }
    const samples: Int16Array<ArrayBuffer>[] = [];
    for (const channel of channels) {
      const target = new Int16Array(length);
      await inSteps(length, (i) => {
        target[i] = Math.round((channel[i] / peak) * MAX_INT16);
      });
      samples.push(target);
    }
    // Right before writing, because the track can be deleted meanwhile.
    if (this.isClosed) return;
    await saveRender({
      trackId: this.trackId,
      kind,
      key,
      sampleRate,
      channelCount: numberOfChannels,
      peak,
      samples: new Blob(samples),
    });
  }

  /** The browser decodes for the device that plays, which can change. */
  private getKey(name: string): string {
    const { sampleRate, length } = this.original;
    return [RENDER_VERSION, sampleRate, length, name].join('|');
  }
}

/** Lets the page go on now and then. */
async function inSteps(
  count: number,
  step: (index: number) => void,
): Promise<void> {
  for (let start = 0; start < count; start += SAMPLES_BETWEEN_BREAKS) {
    if (start > 0) await new Promise((resolve) => setTimeout(resolve));
    const end = Math.min(count, start + SAMPLES_BETWEEN_BREAKS);
    for (let i = start; i < end; i++) step(i);
  }
}

function warn(what: string, error: unknown): void {
  console.warn(`[renders] ${what}`, error);
}

export default KeptRenders;
