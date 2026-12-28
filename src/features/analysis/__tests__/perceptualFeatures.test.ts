import { describe, expect, it } from 'vitest';
import {
  BINS_PER_OCTAVE,
  computeKernel,
  HOP_SECONDS,
  MIN_FREQUENCY,
} from '../CQTAnalyser';
import {
  buildFlowLine,
  CH,
  CHANNELS,
  DEFAULT_LINE_OPTIONS,
} from '../../stringmode/flowLine';
import { isPercussive, PerceptualAnalyser } from '../perceptualFeatures';

const SAMPLE_RATE = 44100;
const kernel = computeKernel(SAMPLE_RATE);

/** The production tap point: the kernel's magnitudes, before bytes. */
function analyse(signal: Float32Array) {
  const analyser = new PerceptualAnalyser({
    binCount: kernel.numberBins,
    binsPerOctave: BINS_PER_OCTAVE,
    minFrequency: MIN_FREQUENCY,
    hop: HOP_SECONDS,
  });
  const frames = Math.floor(signal.length / kernel.hopSize);
  for (let f = 0; f < frames; f++) {
    const centre = (f + 1) * kernel.hopSize;
    analyser.push(
      kernel.bins.map((bin) => {
        const start = centre - (bin.length >> 1);
        let re = 0;
        let im = 0;
        for (let n = 0; n < bin.length; n++) {
          const x = signal[start + n] ?? 0;
          re += x * bin.cosValues[n];
          im += x * bin.sinValues[n];
        }
        return Math.hypot(re, im);
      }),
    );
  }
  return analyser.finish();
}

function tone(
  midi: number,
  partials: number[],
  gain = 0.3,
  seconds = 0.6,
): Float32Array {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  return Float32Array.from({ length: seconds * SAMPLE_RATE }, (_, i) =>
    partials.reduce(
      (sum, a, h) =>
        sum +
        gain * a * Math.sin((2 * Math.PI * hz * (h + 1) * i) / SAMPLE_RATE),
      0,
    ),
  );
}

function noise(gain = 0.3, seconds = 0.6): Float32Array {
  let seed = 1;
  return Float32Array.from({ length: seconds * SAMPLE_RATE }, () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return gain * ((seed / 0x7fffffff) * 2 - 1);
  });
}

const MIDDLE = 12;

describe('PerceptualAnalyser', () => {
  it.each([
    ['a bright low bass', 33, [0.4, 1, 0.8, 0.6, 0.4, 0.3]],
    // The common case on recorded bass, and where a naive peak-pick lands an
    // octave high.
    ['a bass whose fundamental is 30 dB down', 33, [0.03, 1, 0.8, 0.6, 0.4]],
    ['a voice-like tone', 64, [1, 0.6, 0.8, 0.3, 0.2]],
    ['a pure high tone', 88, [1]],
  ])('finds the fundamental of %s', (_name, midi, partials) => {
    const { pitch } = analyse(tone(midi, partials));
    expect(Math.abs(pitch[MIDDLE] - midi)).toBeLessThan(0.3);
  });

  it('roughly halves loudness for every 10 dB, as sones do', () => {
    const loud = analyse(tone(64, [1, 0.5, 0.3], 0.3)).loudness[MIDDLE];
    const soft = analyse(tone(64, [1, 0.5, 0.3], 0.03)).loudness[MIDDLE];
    expect(loud / soft).toBeGreaterThan(3); // 20 dB: about 4x
    expect(loud / soft).toBeLessThan(5.5);
  });

  it('keeps growing where the byte window would have clipped', () => {
    const a = analyse(tone(64, [1], 0.25)).loudness[MIDDLE];
    const b = analyse(tone(64, [1], 0.9)).loudness[MIDDLE];
    expect(b / a).toBeGreaterThan(1.3);
  });

  it('separates a tone from noise', () => {
    // Median over the take: a single noise frame can look peaky by chance.
    const median = (series: Float32Array) =>
      [...series.slice(3, -3)].sort((a, b) => a - b)[(series.length - 6) >> 1];
    expect(median(analyse(tone(57, [1, 0.6, 0.4])).tonalness)).toBeGreaterThan(
      0.8,
    );
    expect(median(analyse(noise(0.3, 2)).tonalness)).toBeLessThan(0.45);
  });

  it('measures breath as noise between the partials', () => {
    const clean = tone(57, [1, 0.6, 0.4]);
    const air = noise(0.25);
    const breathy = clean.map((v, i) => v + air[i]);
    expect(analyse(breathy).noisiness[MIDDLE]).toBeGreaterThan(
      analyse(clean).noisiness[MIDDLE] + 0.1,
    );
  });

  it('tells hits that die away from notes that hold', () => {
    const shape = (tail: number) => {
      const x = noise(0.4, 3);
      return analyse(
        x.map((v, i) => {
          const age = (i / SAMPLE_RATE) % 0.5;
          return v * Math.exp(-age / tail);
        }),
      );
    };
    expect(isPercussive(shape(0.03))).toBe(true);
    expect(isPercussive(shape(2))).toBe(false);
  });

  it('moves tristimulus and sharpness with timbre, not with pitch', () => {
    const dull = analyse(tone(52, [1, 0.1]));
    const bright = analyse(tone(52, [1, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8]));
    expect(bright.tristimulus[MIDDLE * 3 + 2]).toBeGreaterThan(
      dull.tristimulus[MIDDLE * 3 + 2] + 0.2,
    );
    expect(bright.sharpness[MIDDLE]).toBeGreaterThan(dull.sharpness[MIDDLE]);
    expect(Math.abs(bright.pitch[MIDDLE] - dull.pitch[MIDDLE])).toBeLessThan(
      0.3,
    );
  });

  it('reports silence as silence, with only pitch undefined', () => {
    const f = analyse(new Float32Array(0.3 * SAMPLE_RATE));
    expect(f.loudness[5]).toBeLessThan(0.01);
    expect(Number.isNaN(f.pitch[5])).toBe(true);
    for (const series of [f.tonalness, f.sharpness, f.regionMidi, f.attack]) {
      expect(series.every(Number.isFinite)).toBe(true);
    }
  });
});

describe('12-TET', () => {
  it('spaces semitones evenly from audio to ribbon height', () => {
    const scale = Array.from({ length: 25 }, (_, i) => 48 + i);
    const drawn = scale.map((midi) => {
      const features = analyse(tone(midi, [1, 0.5, 0.3], 0.3, 0.4));
      const line = buildFlowLine(
        features,
        Math.max(...features.loudness),
        DEFAULT_LINE_OPTIONS,
      );
      const middle = Math.floor(line.count / 2);
      return line.data[middle * CHANNELS + CH.pitch];
    });
    scale.forEach((midi, i) => {
      expect(Math.abs(drawn[i] - midi)).toBeLessThan(0.25);
    });
    const steps = drawn.slice(1).map((p, i) => p - drawn[i]);
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    const deviation = Math.sqrt(
      steps.reduce((sum, d) => sum + (d - mean) ** 2, 0) / steps.length,
    );
    expect(mean).toBeCloseTo(1, 1);
    expect(deviation / mean).toBeLessThan(0.15);
  });
});

describe('note onsets leave a mark', () => {
  const NOTE_S = 0.4;
  const NOTES = 4;
  const PARTIALS = [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6];
  const eased = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };

  /** One voice that never stops: only its level says where a note begins. */
  function sung(midi: number, level: (time: number) => number): Float32Array {
    return tone(midi, PARTIALS, 0.2, NOTE_S * NOTES).map(
      (v, i) => v * level(i / SAMPLE_RATE),
    );
  }
  /** Dips to `depth` for 80 ms around every onset. */
  const reattacked = (depth: number) => (time: number) => {
    const distance = Math.abs(time - NOTE_S * Math.round(time / NOTE_S));
    return depth + (1 - depth) * eased(distance / 0.04);
  };
  /** Struck notes ring on under the ones that follow. */
  function struck(midi: number): Float32Array {
    const out = new Float32Array(NOTE_S * NOTES * SAMPLE_RATE);
    for (let start = 0; start < out.length; start += NOTE_S * SAMPLE_RATE) {
      const note = tone(midi, PARTIALS, 0.1, NOTE_S * NOTES);
      for (let i = start; i < out.length; i++) {
        const age = (i - start) / SAMPLE_RATE;
        out[i] += note[i - start] * Math.min(1, age / 0.004) * Math.exp(-age);
      }
    }
    return out;
  }
  function marksOf(signal: Float32Array) {
    const line = buildFlowLine(analyse(signal), 5);
    const strongest = (from: number, to: number) => {
      let mark = 0;
      for (let i = 0; i < line.count; i++) {
        const time = (i + 1) * line.hop;
        if (time < from || time > to) continue;
        mark = Math.max(mark, line.data[i * CHANNELS + CH.attack]);
      }
      return mark;
    };
    const onsets = [1, 2, 3].map((note) => note * NOTE_S);
    return {
      atOnsets: Math.min(...onsets.map((t) => strongest(t - 0.06, t + 0.1))),
      between: Math.max(
        ...onsets.slice(0, 2).map((t) => strongest(t + 0.15, t + 0.3)),
      ),
    };
  }

  it.each([48, 60, 72])('when the same string is struck again (%i)', (midi) => {
    const { atOnsets, between } = marksOf(struck(midi));
    expect(atOnsets).toBeGreaterThan(0.6);
    expect(between).toBeLessThan(0.1);
  });

  it.each([48, 60, 72])('when a held note is bowed again (%i)', (midi) => {
    const { atOnsets, between } = marksOf(sung(midi, reattacked(0.3)));
    expect(atOnsets).toBeGreaterThan(0.6);
    expect(between).toBeLessThan(0.1);
  });

  it('but not while a note is held, nor in its tremolo', () => {
    const TREMOLO_HZ = 6;
    const tremolo = (time: number) =>
      0.9 + 0.1 * Math.sin(2 * Math.PI * TREMOLO_HZ * time);
    expect(marksOf(sung(60, () => 1)).atOnsets).toBeLessThan(0.05);
    const { atOnsets, between } = marksOf(sung(60, tremolo));
    expect(Math.max(atOnsets, between)).toBeLessThan(0.25);
  });
});
