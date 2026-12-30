import {
  afterEach,
  beforeEach,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import { logSlowResponses } from '../slowResponses';

const FRAME_MS = 16;
let now = 0;
let nextFrame: (() => void) | null = null;
let warn: MockInstance<typeof console.warn>;
let stop: () => void;

beforeEach(() => {
  now = 1000;
  nextFrame = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    nextFrame = null;
  });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  document.body.innerHTML = `
    <button title="Edit"><svg></svg></button>
    <span data-slot="slider"><span role="slider" aria-label="Time"></span></span>
    <canvas></canvas>`;
  stop = logSlowResponses();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('names the button, and says how long nothing moved after a tap', () => {
  tap('svg', 1600);
  settle();
  expect(warn.mock.calls).toEqual([['Slow: "Edit", 1.6 s after letting go']]);
});

it('says nothing about a quick tap', () => {
  tap('svg', 150);
  settle();
  expect(warn).not.toHaveBeenCalled();
});

it('counts the steps of a drag that kept the finger waiting', () => {
  press('[data-slot=slider]');
  pass(20, 340, 30, 120, 90);
  release();
  settle();
  expect(warn.mock.calls).toEqual([
    ['Slow: "Time", held up 2 times while touched, longest 340 ms'],
  ]);
});

it('tells a drag from what follows when it is let go', () => {
  press('[data-slot=slider]');
  pass(20, 140);
  release();
  pass(500);
  settle();
  expect(warn.mock.calls).toEqual([
    [
      'Slow: "Time", held up once while touched, longest 140 ms, 500 ms after letting go',
    ],
  ]);
});

it('counts a hold that ends in the middle of the wait', () => {
  press('canvas');
  now += 50;
  release();
  pass(300);
  settle();
  expect(warn.mock.calls).toEqual([
    ['Slow: the page, 300 ms after letting go'],
  ]);
});

it('stops watching a second after the finger is gone', () => {
  tap('svg', 20);
  settle();
  expect(nextFrame).toBeNull();
});

it('reports a tap although the next one comes at once', () => {
  tap('svg', 700);
  press('canvas');
  expect(warn).toHaveBeenCalledOnce();
});

it('does not take a page in the background for a slow one', () => {
  press('svg');
  release();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  now += 60_000;
  expect(nextFrame).toBeNull();
  stop();
  expect(warn).not.toHaveBeenCalled();
});

function tap(selector: string, busyMs: number): void {
  press(selector);
  pass(FRAME_MS);
  release();
  pass(busyMs);
}

function press(selector: string): void {
  dispatch('pointerdown', document.querySelector(selector)!);
}

function release(): void {
  dispatch('pointerup', document.body);
}

function dispatch(type: string, target: Element): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true }));
}

/** Frames, with so much time before each. */
function pass(...gaps: number[]): void {
  for (const gap of gaps) {
    now += gap;
    nextFrame?.();
  }
}

function settle(): void {
  pass(...Array.from({ length: 80 }, () => FRAME_MS));
}
