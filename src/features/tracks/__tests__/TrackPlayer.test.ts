import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Tone from 'tone';
import TrackPlayer from '../TrackPlayer';

// How it sounds is measured in `e2e/track-pitch.spec.ts`.

const sound = {} as AudioBuffer;
const players = () =>
  vi.mocked(Tone.Player).mock.results.map(({ value }) => value);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  setTransport('stopped');
});

// `position` is what sounds now. The transport is one lookahead further.
function setTransport(state: string, position = 0) {
  const transport = Tone.getTransport();
  vi.mocked(transport.getSecondsAtTime).mockReturnValue(position);
  Object.assign(transport, {
    state,
    seconds: position + Tone.getContext().lookAhead,
  });
}

it('is silent without a sound', () => {
  new TrackPlayer(0, 0);
  expect(Tone.Player).not.toHaveBeenCalled();
});

it('exchanges the sound at once when nothing plays', () => {
  const player = new TrackPlayer(5, 0.1);
  player.setSound(sound);
  player.setSound(sound);
  const [first, second] = players();
  expect(first.dispose).toHaveBeenCalled();
  expect(second.start).toHaveBeenCalledWith(5, 0.1);
});

it('lets the old sound go on until the new one has begun', () => {
  const player = new TrackPlayer(0, 0);
  player.setSound(sound);
  setTransport('started', 1);
  player.setSound(sound);
  const [first, second] = players();
  expect(second.start).toHaveBeenCalled();
  expect(first.volume.rampTo).toHaveBeenCalled();
  vi.advanceTimersByTime(Tone.getContext().lookAhead * 1000);
  expect(first.dispose).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(first.dispose).toHaveBeenCalledOnce();
  expect(second.dispose).not.toHaveBeenCalled();
});

// Tone starts what lies ahead and joins in to what has begun to sound. What
// starts between the two would stay silent until the next press of play.
it('waits while the track is just about to begin', () => {
  const player = new TrackPlayer(1, 0);
  setTransport('started', 0.98);
  player.setSound(sound);
  vi.advanceTimersByTime(10);
  expect(Tone.Player).not.toHaveBeenCalled();
  setTransport('started', 1.01);
  vi.runAllTimers();
  expect(Tone.Player).toHaveBeenCalledOnce();
});

it('does not come back to a sound that was replaced or is gone', () => {
  const player = new TrackPlayer(1, 0);
  setTransport('started', 0.98);
  player.setSound(sound);
  const newer = {} as AudioBuffer;
  player.setSound(newer);
  setTransport('started', 1.01);
  vi.runAllTimers();
  expect(Tone.Player).toHaveBeenCalledExactlyOnceWith(newer);

  setTransport('started', 0.98);
  player.setSound(sound);
  player.dispose();
  vi.runAllTimers();
  expect(Tone.Player).toHaveBeenCalledOnce();
});

it('takes every player off the transport when it goes', () => {
  const player = new TrackPlayer(0, 0);
  player.setSound(sound);
  setTransport('started', 1);
  player.setSound(sound);
  player.dispose();
  vi.runAllTimers();
  for (const { dispose } of players()) expect(dispose).toHaveBeenCalledOnce();
});
