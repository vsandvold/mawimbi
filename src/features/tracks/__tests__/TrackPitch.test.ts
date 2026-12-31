import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TrackPitch, { PITCH_DEBOUNCE_MS } from '../TrackPitch';

const renderPitch = vi.hoisted(() => vi.fn());
vi.mock('../renderPitch', () => ({ default: renderPitch }));

const original = { name: 'original' } as unknown as AudioBuffer;
const shifted = (semitones: number) =>
  ({ semitones }) as unknown as AudioBuffer;
const onSound = vi.fn();

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  renderPitch.mockImplementation(async (_, semitones) => shifted(semitones));
});
afterEach(() => vi.useRealTimers());

const settle = (ms = PITCH_DEBOUNCE_MS) => vi.advanceTimersByTimeAsync(ms);

it('starts with the original', () => {
  const pitch = new TrackPitch(original, 0, onSound);
  expect(pitch.state.value).toEqual({
    sound: { audioBuffer: original, semitones: 0 },
    status: 'ready',
  });
});

it('keeps the current sound until the new one is ready', async () => {
  const pitch = new TrackPitch(original, 0, onSound);
  pitch.set(3);
  expect(pitch.state.value).toEqual({
    sound: { audioBuffer: original, semitones: 0 },
    status: 'rendering',
  });
  expect(onSound).not.toHaveBeenCalled();
  await settle();
  expect(renderPitch).toHaveBeenCalledExactlyOnceWith(original, 3);
  expect(onSound).toHaveBeenCalledExactlyOnceWith(shifted(3));
  expect(pitch.state.value).toEqual({
    sound: { audioBuffer: shifted(3), semitones: 3 },
    status: 'ready',
  });
});

it('renders quick taps once', async () => {
  const pitch = new TrackPitch(original, 0, onSound);
  pitch.set(1);
  await settle(PITCH_DEBOUNCE_MS - 1);
  pitch.set(2);
  await settle(PITCH_DEBOUNCE_MS - 1);
  pitch.set(3);
  await settle();
  expect(renderPitch).toHaveBeenCalledExactlyOnceWith(original, 3);
});

it('drops a render that a newer value made void', async () => {
  const slow = deferred();
  renderPitch.mockReturnValueOnce(slow.promise);
  const pitch = new TrackPitch(original, 0, onSound);
  pitch.set(1);
  await settle();
  pitch.set(2);
  await settle();
  slow.resolve(shifted(1));
  await settle();
  expect(onSound).toHaveBeenCalledExactlyOnceWith(shifted(2));
});

it('returns to the original at once, and renders nothing', async () => {
  const pitch = new TrackPitch(original, 0, onSound);
  pitch.set(3);
  await settle();
  renderPitch.mockClear();
  pitch.set(0);
  expect(onSound).toHaveBeenLastCalledWith(original);
  expect(pitch.state.value.status).toBe('ready');
  await settle();
  expect(renderPitch).not.toHaveBeenCalled();
});

it('has nothing to do when a change is taken back in time', async () => {
  const pitch = new TrackPitch(original, 0, onSound);
  pitch.set(3);
  await settle();
  onSound.mockClear();
  renderPitch.mockClear();
  pitch.set(4);
  pitch.set(3);
  await settle();
  expect(pitch.state.value.status).toBe('ready');
  expect(renderPitch).not.toHaveBeenCalled();
  expect(onSound).not.toHaveBeenCalled();
});

it('has no sound while a loaded track is rendered', async () => {
  const pitch = new TrackPitch(original, -2, onSound);
  expect(pitch.state.value).toEqual({ sound: null, status: 'rendering' });
  await settle(0);
  expect(onSound).toHaveBeenCalledExactlyOnceWith(shifted(-2));
});

it.each([
  ['loaded', -2, 1],
  ['changed', 0, 0],
])(
  'plays the original when a render fails (%s)',
  async (_name, start, exchanges) => {
    renderPitch.mockRejectedValue(new Error('no worklet'));
    const pitch = new TrackPitch(original, start, onSound);
    pitch.set(5);
    await settle();
    expect(pitch.state.value).toEqual({
      sound: { audioBuffer: original, semitones: 0 },
      status: 'failed',
    });
    expect(onSound).toHaveBeenCalledTimes(exchanges);
    expect(warn).toHaveBeenCalled();
    // And another try can work.
    renderPitch.mockImplementation(async (_, n) => shifted(n));
    pitch.set(6);
    await settle();
    expect(onSound).toHaveBeenLastCalledWith(shifted(6));
  },
);

it('drops the render of a track that is gone', async () => {
  const slow = deferred();
  renderPitch.mockReturnValueOnce(slow.promise);
  const pitch = new TrackPitch(original, 3, onSound);
  await settle(0);
  pitch.cancel();
  slow.resolve(shifted(3));
  await settle();
  expect(onSound).not.toHaveBeenCalled();
});

it('renders one track at a time', async () => {
  const slow = deferred();
  renderPitch.mockReturnValueOnce(slow.promise);
  new TrackPitch(original, 1, onSound);
  new TrackPitch(original, 2, onSound);
  await settle(0);
  expect(renderPitch).toHaveBeenCalledOnce();
  slow.resolve(shifted(1));
  await settle(0);
  expect(renderPitch).toHaveBeenCalledTimes(2);
});

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
}

it('takes a sound that was kept instead of rendering it again', async () => {
  const kept = shifted(3);
  const renders = {
    load: vi.fn(async (_: string, name: string) =>
      name === '3' ? kept : null,
    ),
    keep: vi.fn(),
  };
  const pitch = new TrackPitch(original, 3, onSound, renders as never);
  await settle();
  expect(renderPitch).not.toHaveBeenCalled();
  expect(pitch.state.value.sound?.audioBuffer).toBe(kept);
  expect(renders.keep).toHaveBeenLastCalledWith(
    'track',
    new Map([['3', kept]]),
  );
  pitch.set(4);
  await settle();
  expect(renderPitch).toHaveBeenCalledExactlyOnceWith(original, 4);
  pitch.set(0);
  expect(renders.keep).toHaveBeenLastCalledWith('track', new Map());
});
