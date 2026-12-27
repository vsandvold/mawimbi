import { beforeEach, expect, it } from 'vitest';
import { FlowScene } from '../FlowScene';
import { TrackLight } from '../TrackLight';

const REST = 0.9;
let scene: FlowScene;

beforeEach(() => {
  scene = new FlowScene();
  ['a', 'b', 'c'].forEach((trackId, lane) =>
    scene.setTrack(trackId, {
      hue: 0,
      gain: 1,
      opacity: trackId === 'c' ? 0 : REST,
      lane,
      laneCount: 3,
    }),
  );
});

it('goes from one track to the next with the finger', () => {
  const light = new TrackLight(scene, () => false);
  light.follow('a', 'b', 0.25);
  const [a, b, c] = opacities();
  expect(a).toBeGreaterThan(b);
  expect(b).toBeGreaterThan(c);
  light.follow('a', 'b', 0.75);
  expect(opacities()[0]).toBeLessThan(opacities()[1]);
});

it('shows a muted track that it goes to', () => {
  const light = new TrackLight(scene, () => false);
  light.follow('b', 'c', 1);
  expect(opacities()[2]).toBeCloseTo(REST);
});

it('stays a moment on the new track, and then is gone', () => {
  const light = new TrackLight(scene, () => false);
  light.follow('a', 'b', 0.5);
  light.settleOn('b', 0);
  for (let now = 0; now <= 300; now += 20) light.update(now);
  expect(opacities()[1]).toBeCloseTo(REST);
  expect(opacities()[0]).toBeLessThan(0.5);
  for (let now = 320; now <= 1400; now += 20) light.update(now);
  expect(opacities()).toEqual([REST, REST, 0]);
  const { version } = scene;
  light.update(2000);
  expect(scene.version).toBe(version);
});

it('does not glide for those who want no motion', () => {
  const light = new TrackLight(scene, () => true);
  light.settleOn('b', 0);
  light.update(1);
  expect(opacities()[1]).toBeCloseTo(REST);
  expect(opacities()[0]).toBeCloseTo(0.3);
});

function opacities(): number[] {
  return scene.layers.map(({ opacity }) => opacity);
}
