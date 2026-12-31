import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { Blob as NodeBlob } from 'node:buffer';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  clearRenders,
  deleteRenders,
  loadRender,
  resetRenderDB,
} from '../../storage/RenderStorage';
import * as storage from '../../storage/RenderStorage';
import KeptRenders from '../KeptRenders';

class FakeAudioBuffer {
  readonly length: number;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  private readonly channels: Float32Array[];
  constructor({ length, sampleRate, numberOfChannels }: AudioBufferOptions) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.numberOfChannels = numberOfChannels ?? 1;
    this.channels = Array.from(
      { length: this.numberOfChannels },
      () => new Float32Array(length),
    );
  }
  getChannelData(channel: number) {
    return this.channels[channel];
  }
}

const makeSound = (channels: number[][], sampleRate = 48000): AudioBuffer => {
  const sound = new FakeAudioBuffer({
    length: channels[0].length,
    sampleRate,
    numberOfChannels: channels.length,
  });
  channels.forEach((data, i) => sound.getChannelData(i).set(data));
  return sound as unknown as AudioBuffer;
};
const original = makeSound([[0, 0, 0]]);
const higher = makeSound([
  [0.5, -1.5, 0.25],
  [0, 1, -0.1],
]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const open = (trackId = 'a', sound = original) =>
  new KeptRenders(trackId, sound);

beforeEach(() => {
  vi.stubGlobal('AudioBuffer', FakeAudioBuffer);
  // The one of jsdom cannot be stored.
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  resetRenderDB();
});

it('brings back a sound, also one that is louder than 1', async () => {
  open().keep('track', new Map([['2', higher]]));
  await settle();
  const loaded = (await open().load('track', '2'))!;
  expect(loaded.sampleRate).toBe(48000);
  for (const channel of [0, 1]) {
    const samples = [...loaded.getChannelData(channel)];
    [...higher.getChannelData(channel)].forEach((sample, i) =>
      expect(samples[i]).toBeCloseTo(sample, 4),
    );
  }
});

it('has nothing for another pitch, track, kind or device', async () => {
  open().keep('track', new Map([['2', higher]]));
  await settle();
  expect(await open().load('track', '3')).toBeNull();
  expect(await open('b').load('track', '2')).toBeNull();
  expect(await open().load('part', '2')).toBeNull();
  const elsewhere = open('a', makeSound([[0, 0, 0]], 44100));
  expect(await elsewhere.load('track', '2')).toBeNull();
});

it('keeps only what is in use, and writes it once', async () => {
  const save = vi.spyOn(storage, 'saveRender');
  const renders = open();
  renders.keep('track', new Map([['2', higher]]));
  renders.keep('part', new Map([['x', higher]]));
  renders.keep(
    'part',
    new Map([
      ['x', higher],
      ['y', higher],
    ]),
  );
  renders.keep('part', new Map([['y', higher]]));
  await settle();
  expect(save).toHaveBeenCalledTimes(3);
  const reopened = open();
  expect(await reopened.load('part', 'x')).toBeNull();
  expect(await reopened.load('part', 'y')).not.toBeNull();
  // What was only loaded is known as well.
  reopened.keep('part', new Map());
  await settle();
  expect(await open().load('part', 'y')).toBeNull();
  expect(await open().load('track', '2')).not.toBeNull();
});

it('leaves nothing behind for a track that was deleted meanwhile', async () => {
  const renders = open();
  renders.keep('track', new Map([['2', higher]]));
  renders.close();
  await settle();
  expect(await clearRenders()).toBe(false);
});

it('deletes those of the given tracks only', async () => {
  for (const id of ['a', 'b', 'ab']) {
    open(id).keep('track', new Map([['2', higher]]));
  }
  await settle();
  await deleteRenders(['a']);
  expect(await open('a').load('track', '2')).toBeNull();
  expect(await open('ab').load('track', '2')).not.toBeNull();
  expect(await open('b').load('track', '2')).not.toBeNull();
});

it('renders again when the storage fails', async () => {
  vi.stubGlobal('indexedDB', {
    open: () => {
      throw new Error('denied');
    },
  });
  expect(await open().load('track', '2')).toBeNull();
  open().keep('track', new Map([['2', higher]]));
  await settle();
  expect(console.warn).toHaveBeenCalledTimes(2);
  await expect(loadRender('a', 'track', '2')).rejects.toThrow('denied');
});
