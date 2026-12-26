// Spec 010, milestone 1: the tap in the CQT loop, and what it hears in the
// fixtures the e2e specs use.
import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  hzToMidi,
  isPercussive,
  type PerceptualFeatures,
} from '../../stringmode/perceptualFeatures';
import { analyseCQT, analyseCQTChunked, magnitudeToByte } from '../CQTAnalyser';
import {
  analysePercepts,
  createPerceptualAnalyser,
  perceptBuffers,
  perceptHopSeconds,
} from '../percepts';

/** The mono 16-bit files `generate-wav.mjs` writes. */
function readFixture(name: string) {
  const file = readFileSync(path.resolve('e2e/fixtures', name));
  const samples = new Int16Array(
    file.buffer.slice(file.byteOffset + 44, file.byteOffset + file.length),
  );
  return {
    signal: Float32Array.from(samples, (v) => v / 32768),
    sampleRate: file.readUInt32LE(24),
  };
}

function hear(name: string): PerceptualFeatures {
  const { signal, sampleRate } = readFixture(name);
  return analysePercepts([signal], sampleRate, signal.length);
}

const timeOf = (features: PerceptualFeatures, frame: number) =>
  (frame + 1) * features.hop;

describe('the tap', () => {
  const { signal, sampleRate } = readFixture('test-chirp-10s.wav');
  const short = signal.subarray(0, 3 * sampleRate);
  const plain = analyseCQT([short], sampleRate, short.length);

  it('leaves every existing byte as it was', () => {
    const chunked: Uint8Array[] = [];
    const tapped = analyseCQTChunked(
      [short],
      sampleRate,
      short.length,
      50,
      (frames) => chunked.push(...frames),
      () => {},
    );
    expect(tapped).toEqual(plain);
    expect(chunked).toEqual(plain.frequencyFrames);
  });

  it('hands over the magnitudes those bytes were made from', () => {
    let frame = 0;
    analyseCQTChunked(
      [short],
      sampleRate,
      short.length,
      Infinity,
      undefined,
      (magnitudes) => {
        const bytes = Uint8Array.from(magnitudes, magnitudeToByte);
        // Stored as 32-bit floats, so a value on the edge may round over.
        const worst = bytes.reduce(
          (most, byte, k) =>
            Math.max(most, Math.abs(byte - plain.frequencyFrames[frame][k])),
          0,
        );
        expect(worst).toBeLessThanOrEqual(1);
        frame++;
      },
    );
    expect(frame).toBe(plain.totalFrames);
  });

  it('gives the same percepts with and without the bytes', () => {
    const analyser = createPerceptualAnalyser(sampleRate);
    analyseCQTChunked(
      [short],
      sampleRate,
      short.length,
      Infinity,
      undefined,
      (magnitudes) => analyser.push(magnitudes),
    );
    expect(analyser.finish()).toEqual(
      analysePercepts([short], sampleRate, short.length),
    );
  });

  it('dates frames by the samples they were taken at', () => {
    expect(perceptHopSeconds(48000)).toBe(0.025);
    expect(perceptHopSeconds(44100)).toBeCloseTo(1103 / 44100, 9);
  });

  it('lists every buffer once, so nothing is cloned on the way out', () => {
    const features = analysePercepts([short], sampleRate, 4410);
    expect(new Set(perceptBuffers(features)).size).toBe(9);
  });
});

describe('the e2e fixtures', () => {
  it('test-tone-10s holds one pitch and one loudness', () => {
    const features = hear('test-tone-10s.wav');
    expect(isPercussive(features)).toBe(false);
    const { loudness, pitch, tonalness } = features;
    for (let i = 20; i < features.count - 20; i++) {
      expect(Math.abs(pitch[i] - 69)).toBeLessThan(0.1);
      expect(tonalness[i]).toBeGreaterThan(0.9);
      expect(Math.abs(loudness[i] / loudness[200] - 1)).toBeLessThan(0.02);
    }
  });

  it('test-chirp-10s rises from 200 to 4000 Hz', () => {
    const features = hear('test-chirp-10s.wav');
    // The sieve looks for fundamentals up to MIDI 98, about 2350 Hz.
    const within = Array.from(features.pitch.keys()).filter(
      (i) => i > 10 && 200 + 380 * timeOf(features, i) < 2200,
    );
    const errors = within
      .map((i) =>
        Math.abs(features.pitch[i] - hzToMidi(200 + 380 * timeOf(features, i))),
      )
      .sort((a, b) => a - b);
    expect(errors[Math.floor(errors.length / 2)]).toBeLessThan(0.2);
    expect(errors[Math.floor(errors.length * 0.95)]).toBeLessThan(0.6);
  });

  it('test-click-120bpm is percussion, struck every half second', () => {
    const features = hear('test-click-120bpm.wav');
    expect(isPercussive(features)).toBe(true);
    const peaks = Array.from(features.attack.keys()).filter(
      (i) =>
        features.attack[i] > 0.5 &&
        features.attack[i] >= (features.attack[i - 1] ?? 0) &&
        features.attack[i] > (features.attack[i + 1] ?? 0),
    );
    const times = peaks.map((i) => timeOf(features, i));
    expect(times.length).toBeGreaterThanOrEqual(30);
    for (const time of times) {
      const offBeat = Math.abs(time - Math.round(time * 2) / 2);
      expect(offBeat).toBeLessThan(0.05);
    }
  });
});
