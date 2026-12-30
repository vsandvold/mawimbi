import { beforeEach, expect, it, vi } from 'vitest';
import * as Tone from 'tone';
import { type Clip } from '../clips';
import PartSends from '../PartSends';
import SharedSpace from '../SharedSpace';

const clip = (effects: Partial<Clip> = {}): Clip => ({
  id: 'a',
  start: 0,
  offset: 0,
  length: 1,
  ...effects,
});

let output: Tone.Gain;
let first: Tone.Gain;
let last: Tone.Gain;
let sends: PartSends;

const getLastEcho = () =>
  vi.mocked(Tone.FeedbackDelay).mock.results.at(-1)!
    .value as Tone.FeedbackDelay;

beforeEach(() => {
  output = new Tone.Gain();
  first = new Tone.Gain();
  last = new Tone.Gain();
  sends = new PartSends(
    output,
    { first, last },
    new SharedSpace(new Tone.Gain()),
  );
});

it('makes only what its clips need, and once', () => {
  sends.prepare([clip()]);
  expect([sends.echo, sends.space]).toEqual([null, null]);
  expect(Tone.FeedbackDelay).not.toHaveBeenCalled();
  expect(Tone.Reverb).not.toHaveBeenCalled();

  sends.prepare([clip(), clip({ echo: 10 }), clip({ echo: 90, space: 20 })]);
  const echo = getLastEcho();
  sends.prepare([clip({ echo: 40, space: 1 })]);
  expect(sends.echo!.connect).toHaveBeenCalledExactlyOnceWith(echo);
  expect(echo.connect).toHaveBeenCalledExactlyOnceWith(output);
  expect(sends.space).toBe(first);
  expect(last.connect).toHaveBeenCalledOnce();

  sends.prepare([clip({ space: 1 })]);
  expect(sends.echo).toBeNull();
  expect(echo.dispose).toHaveBeenCalled();
});

it('lets no echo from before sound after a rest', () => {
  sends.prepare([clip({ echo: 10, space: 10 })]);
  const echo = getLastEcho();
  sends.rest();
  expect(echo.dispose).toHaveBeenCalled();
  expect(last.disconnect).toHaveBeenCalled();
  sends.prepare([clip({ echo: 20 })]);
  expect(sends.echo).toBeNull();
  sends.wake();
  expect(getLastEcho()).not.toBe(echo);
  expect(sends.echo).not.toBeNull();
  expect(sends.space).toBeNull();
});

it('follows the tempo of the track, set before or after', () => {
  sends.setEchoSync({ subdivision: 'quarter', bpm: 120 });
  sends.prepare([clip({ echo: 10 })]);
  const delay = getLastEcho().delayTime;
  expect(delay.value).toBe(0.5);
  sends.setEchoSync(null);
  expect(delay.value).toBe(0.25);
});
