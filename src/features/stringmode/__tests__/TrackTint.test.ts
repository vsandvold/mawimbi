import { beforeEach, expect, it } from 'vitest';
import { WHOLE_MIX } from '../../selection/trackInFocus';
import { PAPER_STAGE, type Rgb } from '../stagePalette';
import { FlowScene } from '../FlowScene';
import { TrackTint } from '../TrackTint';

const RED = 29;
const GREEN = 142;
let scene: FlowScene;

beforeEach(() => {
  scene = new FlowScene();
  Object.entries({ red: RED, green: GREEN }).forEach(([trackId, hue], lane) =>
    scene.setTrack(trackId, { hue, gain: 1, opacity: 1, lane, laneCount: 2 }),
  );
});

it('is not there without a drawer', () => {
  const tint = new TrackTint(scene, () => false);
  const { version } = scene;
  tint.update(null, 0);
  tint.update(null, 1000);
  expect(scene.backdrop).toBeNull();
  expect(scene.version).toBe(version);
});

it('fades in, stays, and fades out', () => {
  const tint = new TrackTint(scene, () => false);
  run(tint, 'red', 0, 100);
  const half = scene.backdrop!.right[0];
  run(tint, 'red', 120, 400);
  const { right, left } = scene.backdrop!;
  expect(right[0]).toBeGreaterThan(half);
  expect(right[0]).toBeGreaterThan(right[1]);
  expect(right[0]).toBeGreaterThan(left[0]);
  const { version } = scene;
  tint.update('red', 5000);
  expect(scene.version).toBe(version);
  run(tint, null, 5020, 5400);
  expect(scene.backdrop).toBeNull();
});

it('goes from one colour to the next with the finger, and waits for it', () => {
  const tint = new TrackTint(scene, () => true);
  tint.update('red', 0);
  tint.follow('red', 'green', 0.25);
  const [red, green] = scene.backdrop!.right;
  tint.follow('red', 'green', 0.75);
  expect(scene.backdrop!.right[0]).toBeLessThan(red);
  expect(scene.backdrop!.right[1]).toBeGreaterThan(green);
  const held = scene.backdrop;
  tint.update('red', 1000);
  expect(scene.backdrop).toBe(held);
  tint.letGo();
  tint.update('red', 1020);
  expect(scene.backdrop!.right[0]).toBeGreaterThan(red);
});

it('ends when the drawer closes under the finger', () => {
  const tint = new TrackTint(scene, () => true);
  tint.follow('red', 'green', 0.5);
  tint.update(null, 0);
  expect(scene.backdrop).toBeNull();
});

it('is grey for the whole mix', () => {
  const tint = new TrackTint(scene, () => true);
  tint.update(WHOLE_MIX, 0);
  expect(spread(scene.backdrop!.right)).toBeLessThan(0.001);
});

it('takes the colours of another theme at once, at rest too', () => {
  const tint = new TrackTint(scene, () => true);
  tint.update('red', 0);
  tint.update('red', 1000);
  expect(Math.max(...scene.backdrop!.right)).toBeLessThan(0.5);
  const { contentVersion } = scene;
  scene.setPalette(PAPER_STAGE);
  expect(scene.contentVersion).toBeGreaterThan(contentVersion);
  tint.update('red', 1020);
  const { left, right } = scene.backdrop!;
  expect(Math.min(...left)).toBeGreaterThan(0.8);
  expect(right[0]).toBeGreaterThan(right[1]);
});

function run(
  tint: TrackTint,
  goal: string | null,
  from: number,
  to: number,
): void {
  for (let now = from; now <= to; now += 20) tint.update(goal, now);
}

function spread(rgb: Rgb): number {
  return Math.max(...rgb) - Math.min(...rgb);
}
