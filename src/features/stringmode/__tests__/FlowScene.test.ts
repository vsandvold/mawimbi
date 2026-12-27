import { describe, expect, it } from 'vitest';
import { FlowScene, type SceneTrack } from '../FlowScene';
import { buildTrackLines, RESTING_LINES } from '../trackLines';
import { heldTone, WHOLE } from './featureFixtures';

const track = (change: Partial<SceneTrack> = {}): SceneTrack => ({
  hue: 30,
  gain: 1,
  opacity: 0.9,
  lane: 0,
  laneCount: 1,
  ...change,
});
const lines = buildTrackLines(
  { features: heldTone(80, 60), notes: [], clips: [WHOLE] },
  1,
);

describe('FlowScene', () => {
  it('shows a resting wire until the lines arrive', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track());
    expect(scene.layers).toHaveLength(1);
    expect(scene.layers[0].line).toBe(RESTING_LINES.parts[0].line);

    scene.setLines('a', lines);
    expect(scene.layers).toHaveLength(lines.parts.length);
  });

  it('begins where its lines do, so that both change at once', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track());
    scene.setLines('a', { ...lines, startTime: 3 });
    expect(scene.layers[0].startTime).toBe(3);
  });

  it('gives a part its share of the gain and all of the opacity', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track({ gain: 2, opacity: 0.5 }));
    scene.setLines('a', {
      ...lines,
      parts: [{ ...lines.parts[0], share: 0.5 }],
    });
    expect(scene.layers[0]).toMatchObject({ gain: 1, opacity: 0.5 });
  });

  it('keeps its layers until something changes', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track());
    const before = scene.layers;
    expect(scene.layers).toBe(before);
    scene.setTrack('a', track({ opacity: 0 }));
    expect(scene.layers).not.toBe(before);
  });

  it('forgets a track, with its lines', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track());
    scene.setLines('a', lines);
    scene.removeTrack('a');
    expect(scene.layers).toHaveLength(0);
    scene.setTrack('a', track());
    expect(scene.layers).toHaveLength(1);
  });

  it('is lit for a while without another content', () => {
    const scene = new FlowScene();
    scene.setTrack('a', track());
    const { version, contentVersion } = scene;
    scene.setLight((_, opacity) => opacity / 3);
    expect(scene.layers[0].opacity).toBeCloseTo(0.3);
    expect(scene.getLayersAtRest()[0].opacity).toBe(0.9);
    expect(scene.version).toBeGreaterThan(version);
    expect(scene.contentVersion).toBe(contentVersion);
    scene.setLight(null);
    expect(scene.layers[0].opacity).toBe(0.9);
  });

  it('tells of a new selection, and only then', () => {
    const scene = new FlowScene();
    const { version } = scene;
    scene.setSelection(null);
    expect(scene.version).toBe(version);
    scene.setSelection({ lane: 0, start: 1, end: 2 });
    expect(scene.version).toBeGreaterThan(version);
  });
});
