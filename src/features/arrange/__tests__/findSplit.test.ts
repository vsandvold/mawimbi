import { expect, it } from 'vitest';
import { type PerceptualFeatures } from '../../stringmode/perceptualFeatures';
import { findSplit } from '../findSplit';

const HOP = 0.01;
const COUNT = 200;

it('is at the attack inside, not at the one of the note itself', () => {
  const features = makeFeatures();
  features.attack[frameAt(0.02)] = 1;
  features.attack[frameAt(0.7)] = 0.4;
  expect(findSplit(features, 0, 1)).toBeCloseTo(0.7);
});

it('is where the pitch changes, if nothing is struck', () => {
  const features = makeFeatures();
  features.pitch.fill(64, frameAt(0.4));
  expect(findSplit(features, 0, 1)).toBeCloseTo(0.4, 1);
});

it('is in the middle of what is all the same', () => {
  expect(findSplit(makeFeatures(), 0, 1)).toBe(0.5);
});

it('is not there in a note too short for two', () => {
  expect(findSplit(makeFeatures(), 0, 0.09)).toBeNull();
});

function frameAt(time: number): number {
  return Math.round(time / HOP) - 1;
}

function makeFeatures(): PerceptualFeatures {
  return {
    hop: HOP,
    count: COUNT,
    attack: new Float32Array(COUNT),
    pitch: new Float32Array(COUNT).fill(60),
    tonalness: new Float32Array(COUNT).fill(1),
  } as PerceptualFeatures;
}
