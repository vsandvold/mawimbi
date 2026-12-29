import { beforeEach, expect, it } from 'vitest';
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
let fader: Tone.Channel;
let sends: PartSends;

beforeEach(() => {
  output = new Tone.Gain();
  fader = new Tone.Channel();
  sends = new PartSends(output, fader, new SharedSpace(new Tone.Gain()));
});

it('makes only what its clips need, and once', () => {
  sends.prepare([clip()]);
  expect([sends.echo, sends.space]).toEqual([null, null]);
  expect(Tone.FeedbackDelay).not.toHaveBeenCalled();
  expect(Tone.Reverb).not.toHaveBeenCalled();

  sends.prepare([clip(), clip({ echo: 10 }), clip({ echo: 90, space: 20 })]);
  const { echo } = sends;
  sends.prepare([clip({ echo: 40, space: 1 })]);
  expect(sends.echo).toBe(echo);
  expect(echo!.connect).toHaveBeenCalledExactlyOnceWith(output);
  expect(sends.space).toBe(fader);
  expect(fader.connect).toHaveBeenCalledOnce();

  sends.prepare([clip({ space: 1 })]);
  expect(sends.echo).toBeNull();
  expect(echo!.dispose).toHaveBeenCalled();
});

it('lets no echo from before sound after a rest', () => {
  sends.prepare([clip({ echo: 10, space: 10 })]);
  const { echo } = sends;
  sends.rest();
  expect(echo!.dispose).toHaveBeenCalled();
  expect(fader.disconnect).toHaveBeenCalled();
  sends.prepare([clip({ echo: 20 })]);
  expect(sends.echo).toBeNull();
  sends.wake();
  expect(sends.echo).not.toBe(echo);
  expect(sends.echo).not.toBeNull();
  expect(sends.space).toBeNull();
});

it('follows the tempo of the track, set before or after', () => {
  sends.setEchoSync({ subdivision: 'quarter', bpm: 120 });
  sends.prepare([clip({ echo: 10 })]);
  const delay = (sends.echo as Tone.FeedbackDelay).delayTime;
  expect(delay.value).toBe(0.5);
  sends.setEchoSync(null);
  expect(delay.value).toBe(0.25);
});
