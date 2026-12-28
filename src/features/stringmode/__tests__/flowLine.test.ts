import { describe, expect, it } from 'vitest';
import {
  buildFlowLine,
  buildHazeLine,
  CH,
  CHANNELS,
  COARSENING,
  DEFAULT_LINE_OPTIONS,
  describeTimbre,
  projectReference,
  REST_MIDI,
  withCoarser,
} from '../flowLine';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';

const HOP = 0.025;

/** `null` is a rest. */
function features(pitches: (number | null)[]): PerceptualFeatures {
  const count = pitches.length;
  return {
    hop: HOP,
    count,
    loudness: Float32Array.from(pitches, (p) => (p === null ? 0 : 5)),
    pitch: Float32Array.from(pitches, (p) => p ?? Number.NaN),
    tonalness: Float32Array.from(pitches, (p) => (p === null ? 0 : 1)),
    noisiness: new Float32Array(count).fill(0.02),
    tristimulus: new Float32Array(count * 3).fill(1 / 3),
    sharpness: new Float32Array(count).fill(0.5),
    regionMidi: new Float32Array(count).fill(80),
    regionSpread: new Float32Array(count).fill(6),
    attack: new Float32Array(count),
  };
}
const hold = (midi: number | null, frames: number) =>
  new Array<number | null>(frames).fill(midi);
const pitchOf = (line: { data: Float32Array }, frame: number) =>
  line.data[frame * CHANNELS + CH.pitch];

describe('buildFlowLine', () => {
  it('crosses a note change when it is heard, not after', () => {
    const line = buildFlowLine(features([...hold(60, 40), ...hold(72, 40)]), 5);
    expect(pitchOf(line, 38)).toBeLessThan(66);
    expect(pitchOf(line, 41)).toBeGreaterThan(66);
    expect(pitchOf(line, 44)).toBeCloseTo(72, 0);
  });

  it('rests on the middle line and leans toward a note before it sounds', () => {
    const line = buildFlowLine(
      features([...hold(72, 40), ...hold(null, 60), ...hold(84, 40)]),
      5,
    );
    expect(pitchOf(line, 70)).toBeCloseTo(REST_MIDI, 1);
    expect(pitchOf(line, 96)).toBeGreaterThan(REST_MIDI + 5);
  });

  it('bridges a short gap so a phrase stays one stream', () => {
    const line = buildFlowLine(
      features([...hold(72, 40), ...hold(null, 8), ...hold(74, 40)]),
      5,
    );
    for (let i = 40; i < 48; i++) {
      expect(pitchOf(line, i)).toBeGreaterThan(71.5);
      expect(pitchOf(line, i)).toBeLessThan(74.5);
    }
  });

  it('never emits a non-finite value', () => {
    const f = features([...hold(null, 20), 60, null, 90, ...hold(null, 20)]);
    f.tonalness[21] = Number.NaN;
    expect(buildFlowLine(f, 0).data.every(Number.isFinite)).toBe(true);
  });

  it('describes timbre without exposing pitch as brilliance', () => {
    // Same spectrum an octave apart: less of it lies above the higher note.
    const low = describeTimbre(features([48]), Float32Array.of(48));
    const high = describeTimbre(features([84]), Float32Array.of(84));
    expect(high.brilliance[0]).toBeLessThan(low.brilliance[0]);
  });

  it('hears roughness in low buzz and in breath, not in a high clean tone', () => {
    const rough = (midi: number, noisy: number) => {
      const f = features([midi]);
      f.noisiness[0] = noisy;
      return describeTimbre(f, Float32Array.of(midi)).roughness[0];
    };
    expect(rough(38, 0.02)).toBeGreaterThan(0.4);
    expect(rough(76, 0.02)).toBeLessThan(0.05);
    expect(rough(76, 0.4)).toBeGreaterThan(0.6);
  });

  it('finds ripple in vibrato and none in a steady tone', () => {
    const peak = (pitches: number[]) => {
      const { data } = buildFlowLine(features(pitches), 5);
      return Math.max(
        ...pitches
          .map((_, i) => Math.abs(data[i * CHANNELS + CH.ripple]))
          .slice(20, -20),
      );
    };
    const steady = hold(69, 80) as number[];
    const vibrato = steady.map((p, i) => p + 0.4 * Math.sin(i * 0.85));
    expect(peak(steady)).toBeLessThan(0.02);
    expect(peak(vibrato)).toBeGreaterThan(0.1);
  });

  it('gives a percussive track no pitched ribbon', () => {
    const f = features(hold(60, 40));
    const line = buildFlowLine(f, 5, {
      ...DEFAULT_LINE_OPTIONS,
      percussive: 1,
    });
    expect(line.data[20 * CHANNELS + CH.tonalness]).toBeLessThan(0.15);
    expect(pitchOf(line, 20)).toBeCloseTo(REST_MIDI, 1);
  });
});

describe('buildHazeLine', () => {
  it('sits where the energy is and does not read a note change as noise', () => {
    const f = features([...hold(60, 20), ...hold(76, 20)]);
    const haze = buildHazeLine(f, buildFlowLine(f, 5));
    expect(pitchOf(haze, 10)).toBeGreaterThan(REST_MIDI + 10);
    expect(haze.data[20 * CHANNELS + CH.tonalness]).toBeCloseTo(1, 1);
  });
});

describe('projectReference', () => {
  it('ignores a single stray peak', () => {
    const series = new Float32Array(200).fill(4);
    series[50] = 40;
    expect(projectReference([series])).toBeCloseTo(4);
  });
});

describe('withCoarser', () => {
  /** Ten minutes and a bit of silence, with one hit of a single frame. */
  const COUNT = 24_003;
  const withHitAt = (frame: number) => {
    const data = new Float32Array(COUNT * CHANNELS);
    data[frame * CHANNELS + CH.loudness] = 0.7;
    data[frame * CHANNELS + CH.pitch] = 61;
    return withCoarser({ hop: HOP, count: COUNT, data });
  };

  it.each([0, 12_347, COUNT - 1])(
    'keeps a hit of 25 ms in ten minutes, at frame %i',
    (frame) => {
      const { coarser } = withHitAt(frame);
      expect(coarser).toHaveLength(2);
      coarser!.forEach((data, i) => {
        const at = Math.floor(frame / COARSENING ** (i + 1)) * CHANNELS;
        expect(data[at + CH.loudness]).toBeCloseTo(0.7);
        expect(data[at + CH.pitch]).toBe(61);
      });
    },
  );

  it('covers the line to its end, in ever fewer frames', () => {
    const { coarser } = withHitAt(0);
    const counts = coarser!.map((data) => data.length / CHANNELS);
    expect(counts).toEqual([Math.ceil(COUNT / 8), Math.ceil(COUNT / 64)]);
  });
});
