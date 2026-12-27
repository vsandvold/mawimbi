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
  })),
  SCHEDULE_INTERVAL_SECONDS: 1,
}));

const NOW = 0.05;
const sound = {} as AudioBuffer;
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
  const player = new TrackPlayer(clips);
  player.setSound(sound);
  expect(playClips).not.toHaveBeenCalled();

  emit('start', 0.1, 3);
  expect(playClips).toHaveBeenCalledExactlyOnceWith(
    context,
    sound,
    clips,
    player.output,
    3,
    0.1,
  );
  emit('pause', 0.7);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0.7);
  expect(context.clearInterval).toHaveBeenCalled();
});

it('starts once when it is told of a start twice', () => {
  new TrackPlayer(clips).setSound(sound);
  emit('start', 0.1, 3);
  emit('start', 0.1, 3);
  expect(playClips).toHaveBeenCalledOnce();
});

it('is silent until it has a sound, and then joins in', () => {
  const player = new TrackPlayer(clips);
  Object.assign(transport, { state: 'started' });
  vi.mocked(transport.getSecondsAtTime).mockReturnValue(7);
  emit('start', 0.1, 0);
  expect(playClips).not.toHaveBeenCalled();
  player.setSound(sound);
  expect(vi.mocked(playClips).mock.calls[0].slice(4)).toEqual([7, NOW]);
});

// A track that arrives between a press of play and the news of it would
// otherwise play twice.
it('does not play twice when the start is told of late', () => {
  const player = new TrackPlayer(clips);
  Object.assign(transport, { state: 'started' });
  player.setSound(sound);
  emit('start', 0.1, 0);
  expect(playClips).toHaveBeenCalledTimes(2);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0.1);
});

it('joins in where the transport is when the page was too busy', () => {
  new TrackPlayer(clips).setSound(sound);
  vi.mocked(context.immediate).mockReturnValue(0.3);
  emit('start', 0.1, 2);
  expect(playbacks()[0].stop).toHaveBeenCalledWith(0);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4)).toEqual([2.21, 0.31]);
});

it('joins in later still when that was not enough', () => {
  new TrackPlayer(clips).setSound(sound);
  vi.mocked(context.immediate)
    .mockReturnValue(0.5)
    .mockReturnValueOnce(0.3)
    .mockReturnValueOnce(0.3);
  emit('start', 0.1, 2);
  expect(playClips).toHaveBeenCalledTimes(3);
  expect(vi.mocked(playClips).mock.lastCall!.slice(4)).toEqual([
    expect.closeTo(2.42),
    0.52,
  ]);
});

it('exchanges sound and clips while it plays', () => {
  const player = new TrackPlayer(clips);
  player.setSound(sound);
  emit('start', 0.1, 0);
  const [{ exchange }] = playbacks();
  player.setClips([]);
  expect(exchange).toHaveBeenLastCalledWith(sound, [], NOW);
  const other = {} as AudioBuffer;
  player.setSound(other);
  expect(exchange).toHaveBeenLastCalledWith(other, [], NOW);
  expect(playClips).toHaveBeenCalledOnce();
});

// Volumes froze in the middle of a change (e2e/editing-foundation.spec.ts).
it('keeps its output at work for a while after it stops', () => {
  vi.useFakeTimers();
  const player = new TrackPlayer(clips);
  player.setSound(sound);
  emit('start', 0.1, 0);
  const hold = vi.mocked(context.createConstantSource).mock.results[0].value;
  emit('pause', 0.7);
  vi.advanceTimersByTime(900);
  expect(hold.disconnect).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(hold.disconnect).toHaveBeenCalled();
  vi.useRealTimers();
});

it('leaves the transport when it goes', () => {
  const player = new TrackPlayer(clips);
  player.setSound(sound);
  emit('start', 0.1, 0);
  player.dispose();
  expect(playbacks()[0].stop).toHaveBeenCalled();
  expect(vi.mocked(transport.off).mock.calls).toEqual(
    vi.mocked(transport.on).mock.calls,
  );
});
