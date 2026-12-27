import { beforeEach, expect, it, vi } from 'vitest';
import { type Clip } from '../clips';
import { getPieceKey } from '../clipSegments';
import { type ClipSound } from '../playClips';
import TrackPieces from '../TrackPieces';

// How it sounds is measured in `e2e/edit-notes.spec.ts`.

const renderPiece = vi.hoisted(() => vi.fn());
vi.mock('../renderPitch', () => ({ renderPiece }));

const original = { sampleRate: 1000, numberOfChannels: 1 } as AudioBuffer;
const shiftedTrack = {} as AudioBuffer;
const plain: Clip = { id: 'a', start: 0, offset: 0, length: 1 };
const higher: Clip = { ...plain, id: 'b', start: 1, offset: 1, semitones: 2 };
const longer: Clip = { ...plain, id: 'c', start: 2, offset: 2, stretch: 2 };

const onSound = vi.fn<(sound: ClipSound, clips: Clip[]) => void>();
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  renderPiece.mockImplementation(async (_, piece) => ({ piece }));
});

const settle = () => new Promise((resolve) => setTimeout(resolve));
const make = (clips: Clip[]) => {
  const pieces = new TrackPieces(original, clips, onSound);
  pieces.setSound({ audioBuffer: original, semitones: 0 });
  return pieces;
};
const lastKeys = () => [...onSound.mock.lastCall![0].pieces.keys()];

it('plays clips that were not changed at once', () => {
  const pieces = make([plain]);
  expect(onSound).toHaveBeenCalledExactlyOnceWith(
    { recording: original, pieces: new Map() },
    [plain],
  );
  expect(pieces.state.value.status).toBe('ready');
});

it('keeps what is there until all changed clips are rendered', async () => {
  const pieces = make([plain]);
  const clips = [plain, higher, longer];
  pieces.setClips(clips);
  expect(onSound).toHaveBeenCalledOnce();
  expect(pieces.state.value).toMatchObject({
    status: 'rendering',
    clips: [plain],
    isIncomplete: false,
  });
  await settle();
  expect(onSound).toHaveBeenCalledTimes(2);
  expect(onSound.mock.lastCall![1]).toBe(clips);
  expect(lastKeys()).toEqual([higher, longer].map(getPieceKey));
  expect(pieces.state.value).toMatchObject({ status: 'ready', clips });
  expect(renderPiece.mock.calls.map(([, piece]) => piece)).toEqual([
    { offset: 1000, length: 1000, outputLength: 1000, semitones: 2, tail: 11 },
    { offset: 2000, length: 1000, outputLength: 2000, semitones: 0, tail: 11 },
  ]);
});

it('plays a loaded track without its changed clips until they are there', async () => {
  const pieces = make([plain, higher]);
  expect(lastKeys()).toEqual([]);
  expect(pieces.state.value.isIncomplete).toBe(true);
  await settle();
  expect(lastKeys()).toHaveLength(1);
  expect(pieces.state.value.isIncomplete).toBe(false);
});

it('renders only what is new, also for a clip that was moved or made softer', async () => {
  const pieces = make([higher]);
  await settle();
  renderPiece.mockClear();
  pieces.setClips([{ ...higher, start: 5, gainDb: -3 }]);
  expect(onSound.mock.lastCall![1][0].start).toBe(5);
  pieces.setClips([higher, longer]);
  await settle();
  expect(renderPiece).toHaveBeenCalledOnce();
});

it('drops pieces that are no longer played', async () => {
  const pieces = make([higher]);
  await settle();
  pieces.setClips([plain]);
  expect(lastKeys()).toEqual([]);
});

it('follows the pitch of the track, from the original', async () => {
  const pieces = make([higher]);
  await settle();
  pieces.setSound({ audioBuffer: shiftedTrack, semitones: -5 });
  await settle();
  expect(renderPiece).toHaveBeenLastCalledWith(
    original,
    expect.objectContaining({ semitones: -3 }),
  );
  expect(onSound.mock.lastCall![0].recording).toBe(shiftedTrack);
});

it('skips what a newer edit made void', async () => {
  const pieces = make([plain]);
  pieces.setClips([higher]);
  pieces.setClips([longer]);
  await settle();
  expect(onSound).toHaveBeenCalledTimes(2);
  expect(lastKeys()).toEqual([getPieceKey(longer)]);
  pieces.setClips([higher]);
  pieces.cancel();
  await settle();
  expect(onSound).toHaveBeenCalledTimes(2);
});

it('plays a clip as it was recorded when its render fails, and tries again', async () => {
  const copied = vi.fn();
  vi.stubGlobal(
    'AudioBuffer',
    vi.fn(function (this: object) {
      Object.assign(this, { copyToChannel: copied });
    }),
  );
  const samples = Float32Array.from({ length: 4000 }, (_, i) => i);
  Object.assign(original, { getChannelData: () => samples });
  renderPiece.mockRejectedValueOnce(new Error('no worklet'));
  const pieces = make([longer]);
  await settle();
  expect(pieces.state.value.status).toBe('failed');
  expect(lastKeys()).toHaveLength(1);
  expect(copied.mock.calls[0][0][0]).toBe(2000);
  expect(warn).toHaveBeenCalled();

  pieces.setClips([longer]);
  await settle();
  expect(pieces.state.value.status).toBe('ready');
  vi.unstubAllGlobals();
});
