import { beforeEach, expect, it, vi } from 'vitest';
import * as Tone from 'tone';
import { type Clip } from '../clips';
import { playClips } from '../playClips';
import TrackPlayer from '../TrackPlayer';

// How it sounds is measured in `e2e/clips.spec.ts` and `e2e/track-pitch.spec.ts`.

vi.mock('../playClips', () => ({
  playClips: vi.fn(() => ({
    schedule: vi.fn(),
    exchange: vi.fn(),
    stop: vi.fn(),
    fadeAway: vi.fn(),
  })),
  NO_SENDS: { echo: null, space: null },
  SCHEDULE_INTERVAL_SECONDS: 1,
}));

const NOW = 0.05;
const makeSound = () => ({
  recording: {} as AudioBuffer,
  pieces: new Map<string, AudioBuffer>(),
});
const sound = makeSound();
const clips: Clip[] = [{ id: 'a', start: 5, offset: 0, length: 1 }];
const transport = Tone.getTransport();
const context = Tone.getContext();

const playbacks = () =>
  vi.mocked(playClips).mock.results.map(({ value }) => vi.mocked(value));

function emit(event: string, ...args: unknown[]) {
  for (const [name, listener] of vi.mocked(transport.on).mock.calls) {
    if (name === event) listener(...args);
  }
}

beforeEach(() => {
  Object.assign(transport, { state: 'stopped' });
  vi.mocked(context.immediate).mockReturnValue(0);
});

it('plays from where the transport starts, until it stops', () => {
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  expect(playClips).not.toHaveBeenCalled();

  emit('start', 0.1, 3);
  expect(playClips).toHaveBeenCalledExactlyOnceWith(
    context,
    sound,
    clips,
    player.output,
    3,
    0.1,
    { echo: null, space: null },
  );
  emit('pause', 0.7);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0.7);
  expect(context.clearInterval).toHaveBeenCalled();
});

it('starts once when it is told of a start twice', () => {
  new TrackPlayer().setSound(sound, clips);
  emit('start', 0.1, 3);
  emit('start', 0.1, 3);
  expect(playClips).toHaveBeenCalledOnce();
});

it('is silent until it has a sound, and then joins in', () => {
  const player = new TrackPlayer();
  Object.assign(transport, { state: 'started' });
  vi.mocked(transport.getSecondsAtTime).mockReturnValue(7);
  emit('start', 0.1, 0);
  expect(playClips).not.toHaveBeenCalled();
  player.setSound(sound, clips);
  expect(vi.mocked(playClips).mock.calls[0].slice(4, 6)).toEqual([7, NOW]);
});

// A track that arrives between a press of play and the news of it would
// otherwise play twice.
it('does not play twice when the start is told of late', () => {
  const player = new TrackPlayer();
  Object.assign(transport, { state: 'started' });
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  expect(playClips).toHaveBeenCalledTimes(2);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0.1);
});

it('joins in where the transport is when the page was too busy', () => {
  new TrackPlayer().setSound(sound, clips);
  vi.mocked(context.immediate).mockReturnValue(0.3);
  emit('start', 0.1, 2);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4, 6)).toEqual([2.21, 0.31]);
});

it('joins in later still when that was not enough', () => {
  new TrackPlayer().setSound(sound, clips);
  vi.mocked(context.immediate)
    .mockReturnValue(0.5)
    .mockReturnValueOnce(0.3)
    .mockReturnValueOnce(0.3);
  emit('start', 0.1, 2);
  expect(playClips).toHaveBeenCalledTimes(3);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4, 6)).toEqual([
    expect.closeTo(2.42),
    0.52,
  ]);
});

it('exchanges sound and clips while it plays', () => {
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  const [{ exchange }] = playbacks();
  player.setSound(sound, []);
  expect(exchange).toHaveBeenLastCalledWith(sound, [], NOW);
  const other = makeSound();
  player.setSound(other, []);
  expect(exchange).toHaveBeenLastCalledWith(other, [], NOW);
  expect(playClips).toHaveBeenCalledOnce();
});

// Volumes froze in the middle of a change (e2e/editing-foundation.spec.ts).
it('keeps its output at work for a while after it stops', () => {
  vi.useFakeTimers();
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  const hold = vi.mocked(context.createConstantSource).mock.results[0].value;
  emit('pause', 0.7);
  vi.advanceTimersByTime(900);
  expect(hold.disconnect).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(hold.disconnect).toHaveBeenCalled();
  vi.useRealTimers();
});

// A change is scheduled a little ahead, and was lost when the silence ended
// before it: a track that was heard again after two seconds stayed mute.
it('keeps its output busy a while longer when something is changed', () => {
  vi.useFakeTimers();
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  emit('pause', 0.7);
  const hold = vi.mocked(context.createConstantSource).mock.results[0].value;
  vi.advanceTimersByTime(990);
  player.awaitChange();
  vi.advanceTimersByTime(990);
  expect(hold.disconnect).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20);
  expect(hold.disconnect).toHaveBeenCalled();
  vi.useRealTimers();
});

it('does not end the silence of a track that plays', () => {
  vi.useFakeTimers();
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  player.awaitChange();
  vi.advanceTimersByTime(5000);
  const hold = vi.mocked(context.createConstantSource).mock.results[0].value;
  expect(hold.disconnect).not.toHaveBeenCalled();
  vi.useRealTimers();
});

it('leaves the transport when it goes', () => {
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 0);
  player.dispose();
  expect(playbacks()[0].stop).toHaveBeenCalled();
  expect(vi.mocked(transport.off).mock.calls).toEqual(
    vi.mocked(transport.on).mock.calls,
  );
});

it('stops for a rest, and joins in after it where the transport is', () => {
  const player = new TrackPlayer();
  player.setSound(sound, clips);
  emit('start', 0.1, 3);
  Object.assign(transport, { state: 'started' });
  player.rest();
  expect(playbacks()[0].stop).toHaveBeenCalledWith(NOW);

  vi.mocked(transport.getSecondsAtTime).mockReturnValue(7);
  player.wake();
  expect(playClips).toHaveBeenCalledTimes(2);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4, 6)).toEqual([7, NOW]);
});

it('does not play while it rests', () => {
  const player = new TrackPlayer();
  player.rest();
  player.setSound(sound, clips);
  emit('start', 0.1, 3);
  expect(playClips).not.toHaveBeenCalled();
  player.wake();
  expect(playClips).not.toHaveBeenCalled();
});

it('goes back to the start of a loop at the very moment that it ends', () => {
  new TrackPlayer().setSound(sound, clips);
  emit('start', 0.1, 3);
  emit('loopStart', 1.1, 3);
  expect(playbacks()[0].fadeAway).toHaveBeenCalledWith(1.1);
  expect(playClips).toHaveBeenCalledTimes(2);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4, 6)).toEqual([3, 1.1]);
});
