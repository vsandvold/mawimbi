import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { formatDropouts, logDropouts, readDropouts } from '../dropouts';

const makeContext = (underrunEvents: number, underrunDuration: number) => {
  const playbackStats = { underrunEvents, underrunDuration };
  return { playbackStats } as unknown as AudioContext & {
    playbackStats: typeof playbackStats;
  };
};
const silent = {} as AudioContext;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('reads what the browser counts', () => {
  const dropouts = readDropouts(makeContext(3, 0.12));
  expect(dropouts).toEqual({ count: 3, seconds: 0.12 });
  expect(formatDropouts(dropouts)).toBe('Dropouts 3, 120 ms');
  expect(formatDropouts({ count: 0, seconds: 0 })).toBe('No dropouts');
});

it('says so where the browser does not count', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  logDropouts(silent);
  expect(log).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  expect(formatDropouts(readDropouts(silent))).toContain('not told');
});

it('logs each dropout once, with its own length', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const context = makeContext(0, 0);
  logDropouts(context);
  vi.advanceTimersByTime(1000);
  expect(warn).not.toHaveBeenCalled();

  context.playbackStats.underrunDuration = 0.03;
  vi.advanceTimersByTime(2000);
  context.playbackStats.underrunDuration = 0.05;
  vi.advanceTimersByTime(1000);
  expect(warn.mock.calls).toEqual([
    ['Sound dropped out for 30 ms'],
    ['Sound dropped out for 20 ms'],
  ]);
});
