// Perceptual features for String mode: CQT magnitudes in, percepts out.
//
// Replaces the spike's `extractEnvelopes` statistics (bin-RMS, flatness,
// lowest-strong-peak), which are signal descriptors rather than percepts.
// Every output here corresponds to something a listener can report:
//
//   loudness    summed specific loudness after an equal-loudness correction
//   pitch       fundamental from a harmonic sieve, tracked over time
//   tonalness   how much of the sound the harmonic series explains
//   tristimulus energy in partial 1 / partials 2-4 / partials 5+
//   sharpness   loudness-weighted centroid on the ERB-number scale
//   region      where unpitched sound sits, and how wide it is
//   attack      relative rise in loudness
//
// Input is LINEAR magnitude, tapped before `magnitudeToByte`. The byte
// window is [-80, -30] dB and a full-scale sine reads about -12 dB, so any
// partial above roughly -18 dBFS is clipped and loudness stops growing.

export const REFERENCE_SPL_DB = 85; // SPL assumed for a full-scale sine
export const SPECIFIC_LOUDNESS_EXPONENT = 0.23; // Zwicker; Moore uses 0.2
export const LOUDNESS_ATTACK_S = 0.022; // Glasberg & Moore 2002, a = 0.045/ms
export const LOUDNESS_RELEASE_S = 0.05; // Glasberg & Moore 2002, a = 0.020/ms

/** Width of the sharpness scale, ERB numbers above 4. */
export const SHARPNESS_CAMS = 28;

const PARTIAL_COUNT = 10;
const PARTIAL_DECAY = 0.84;
const CANDIDATES = 6;
const MIN_PITCH_MIDI = 26;
const MAX_PITCH_MIDI = 98;
const SILENCE_SONE = 0.04;

/** ISO 226:2003 60-phon contour, dB above the 1 kHz value. */
const EQUAL_LOUDNESS: readonly (readonly [number, number])[] = [
  [20, 49.5],
  [31.5, 39.1],
  [50, 30],
  [80, 22],
  [125, 15.6],
  [200, 9.9],
  [315, 5.4],
  [500, 2],
  [800, -0.1],
  [1000, 0],
  [1600, 3.2],
  [2500, -2.7],
  [3150, -3.6],
  [4000, -2.4],
  [6300, 6.4],
  [8000, 11.7],
  [12500, 8.6],
  [20000, 40],
];

export type CqtLayout = {
  binCount: number;
  binsPerOctave: number;
  minFrequency: number;
  /** Seconds per frame. */
  hop: number;
};

export type PerceptualFeatures = {
  hop: number;
  count: number;
  /** Short-term loudness, sone-like, NOT normalized. */
  loudness: Float32Array;
  /** MIDI, NaN where nothing pitched was found. */
  pitch: Float32Array;
  /** 0 noise .. 1 fully harmonic. */
  tonalness: Float32Array;
  /** 0 clean .. 1 noise: what sounds between the partials. */
  noisiness: Float32Array;
  /** Tristimulus, three values per frame summing to 1. */
  tristimulus: Float32Array;
  /** 0 dull .. 1 sharp. */
  sharpness: Float32Array;
  /** Loudness-weighted centre of the spectrum, MIDI. */
  regionMidi: Float32Array;
  /** Loudness-weighted spread of the spectrum, semitones. */
  regionSpread: Float32Array;
  /** 0 .. 1 relative loudness rise. */
  attack: Float32Array;
};

type Candidate = { midi: number; bin: number; salience: number };

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/** ERB-number (Cams), Glasberg & Moore 1990. */
export function hzToCam(hz: number): number {
  return 21.4 * Math.log10(1 + 0.00437 * hz);
}

export function equalLoudnessOffsetDb(hz: number): number {
  const table = EQUAL_LOUDNESS;
  if (hz <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (hz > table[i][0]) continue;
    const [f0, d0] = table[i - 1];
    const [f1, d1] = table[i];
    return d0 + ((d1 - d0) * Math.log(hz / f0)) / Math.log(f1 / f0);
  }
  return table[table.length - 1][1];
}

/**
 * Streaming analyser: `push` one frame of magnitudes, `finish` for the
 * tracked result. Streaming so it can run inside the existing chunked CQT
 * loop, and on the live recording path, without holding every frame.
 */
export class PerceptualAnalyser {
  private layout: CqtLayout;
  private gain: Float64Array; // power -> excitation, per bin
  private midi: Float64Array;
  private camWeight: Float64Array; // ERB width each bin stands for
  private cam: Float64Array;
  private offsets: number[];
  private halfOffsets: number[];
  private specific: Float64Array;
  private rows: {
    loudness: number;
    sharpness: number;
    region: number;
    spread: number;
    candidates: Candidate[];
    tones: Float32Array;
  }[] = [];

  constructor(layout: CqtLayout) {
    this.layout = layout;
    const { binCount, binsPerOctave, minFrequency } = layout;
    this.gain = new Float64Array(binCount);
    this.midi = new Float64Array(binCount);
    this.cam = new Float64Array(binCount);
    this.camWeight = new Float64Array(binCount);
    this.specific = new Float64Array(binCount);
    const step = 2 ** (0.5 / binsPerOctave);
    for (let k = 0; k < binCount; k++) {
      const hz = minFrequency * 2 ** (k / binsPerOctave);
      this.midi[k] = hzToMidi(hz);
      this.cam[k] = hzToCam(hz);
      this.camWeight[k] = hzToCam(hz * step) - hzToCam(hz / step);
      // A sine of amplitude A reads A/4 through the normalized Hann kernel.
      const db = REFERENCE_SPL_DB + 12.04 - equalLoudnessOffsetDb(hz);
      this.gain[k] = 10 ** (db / 10);
    }
    this.offsets = [];
    for (let h = 1; h <= PARTIAL_COUNT; h++) {
      this.offsets.push(Math.round(binsPerOctave * Math.log2(h)));
    }
    this.halfOffsets = [1.5, 2.5, 3.5].map((h) =>
      Math.round(binsPerOctave * Math.log2(h)),
    );
  }

  push(magnitudes: ArrayLike<number>): void {
    const { binCount } = this.layout;
    const { specific, gain, cam, camWeight, midi } = this;
    let loudness = 0;
    let sumCam = 0;
    let sumRegion = 1e-9;
    let sumMidi = 0;
    let sumMidi2 = 0;
    for (let k = 0; k < binCount; k++) {
      const m = magnitudes[k];
      const excitation = m * m * gain[k];
      // Threshold-corrected power law: zero at threshold, compressive above.
      const n = (excitation + 1) ** SPECIFIC_LOUDNESS_EXPONENT - 1;
      specific[k] = n;
      const w = n * camWeight[k];
      loudness += w;
      sumCam += w * cam[k];
      // Squared, so the region follows what dominates the sound rather than
      // the middle of everything faintly audible.
      const r = w * n;
      sumRegion += r;
      sumMidi += r * midi[k];
      sumMidi2 += r * midi[k] * midi[k];
    }
    loudness *= 0.08; // to sone-like units
    const total = loudness / 0.08;
    const silent = loudness < SILENCE_SONE;
    const region = silent ? 60 : sumMidi / sumRegion;
    const spread = silent
      ? 0
      : Math.sqrt(Math.max(0, sumMidi2 / sumRegion - region * region));
    const sharpness = silent
      ? 0
      : clamp01((sumCam / total - 4) / SHARPNESS_CAMS);
    this.rows.push({
      loudness,
      sharpness,
      region,
      spread,
      candidates: silent ? [] : this.sieve(),
      tones: Float32Array.from(specific),
    });
  }

  /** Forgets all but the newest `count` frames, or everything. */
  keepNewest(count: number): void {
    this.rows.splice(0, this.rows.length - count);
  }

  /** Harmonic sieve on specific loudness: the best few fundamentals. */
  private sieve(): Candidate[] {
    const { specific, offsets, halfOffsets, midi } = this;
    const { binCount } = this.layout;
    const salience = new Float64Array(binCount);
    let peak = 1e-9;
    for (const value of specific) if (value > peak) peak = value;
    for (let k = 1; k < binCount - 1; k++) {
      if (midi[k] < MIN_PITCH_MIDI || midi[k] > MAX_PITCH_MIDI) continue;
      let sum = 0;
      let odd = 0;
      let weight = 1;
      for (let h = 0; h < offsets.length; h++) {
        const at = k + offsets[h];
        if (at >= binCount - 1) break;
        // Reward the partial, penalize energy half-way to its neighbours:
        // this is what rejects sub-octaves, whose odd partials are gaps.
        const between =
          at + 3 < binCount && at - 3 >= 0
            ? 0.5 * Math.min(specific[at - 3], specific[at + 3])
            : 0;
        const part = weight * (specific[at] - between);
        sum += part;
        if (h % 2 === 0) odd += part; // partials 1, 3, 5...
        weight *= PARTIAL_DECAY;
      }
      if (sum <= 0) continue;
      // An octave too low has no odd partials. A weak fundamental is normal
      // on bass, so it costs only a little.
      const oddness = clamp01((2 * odd) / sum);
      // An octave too high leaves partials unexplained at 1.5, 2.5 and 3.5
      // times itself.
      let missed = 0;
      for (const offset of halfOffsets) {
        const at = k + offset;
        if (at < binCount - 1) {
          missed += Math.max(specific[at - 1], specific[at], specific[at + 1]);
        }
      }
      const own = specific[k] / peak;
      salience[k] =
        ((sum * (0.35 + 0.65 * oddness)) / (1 + (1.2 * missed) / sum)) *
        (0.85 + 0.15 * own);
    }
    const found: Candidate[] = [];
    for (let k = 1; k < binCount - 1; k++) {
      const s = salience[k];
      if (s <= 0 || s < salience[k - 1] || s < salience[k + 1]) continue;
      const curve = salience[k - 1] - 2 * s + salience[k + 1];
      const shift =
        curve < 0
          ? clamp(
              (0.5 * (salience[k - 1] - salience[k + 1])) / curve,
              -0.5,
              0.5,
            )
          : 0;
      found.push({
        bin: k,
        midi: midi[k] + (shift * 12) / this.layout.binsPerOctave,
        salience: s,
      });
    }
    found.sort((a, b) => b.salience - a.salience);
    return found.slice(0, CANDIDATES);
  }

  finish(): PerceptualFeatures {
    const { rows } = this;
    const count = rows.length;
    const { hop } = this.layout;
    const out: PerceptualFeatures = {
      hop,
      count,
      loudness: new Float32Array(count),
      pitch: new Float32Array(count).fill(Number.NaN),
      tonalness: new Float32Array(count),
      noisiness: new Float32Array(count),
      tristimulus: new Float32Array(count * 3),
      sharpness: new Float32Array(count),
      regionMidi: new Float32Array(count),
      regionSpread: new Float32Array(count),
      attack: new Float32Array(count),
    };
    const path = trackPitch(rows.map((r) => r.candidates));
    const rise = 1 - Math.exp(-hop / LOUDNESS_ATTACK_S);
    const fall = 1 - Math.exp(-hop / LOUDNESS_RELEASE_S);
    let short = 0;
    for (let i = 0; i < count; i++) {
      const row = rows[i];
      const before = short;
      short += (row.loudness - short) * (row.loudness > short ? rise : fall);
      out.loudness[i] = short;
      out.attack[i] = clamp01((short - before) / (0.35 * (short + 0.6)));
      out.sharpness[i] = row.sharpness;
      out.regionMidi[i] = row.region;
      out.regionSpread[i] = row.spread;
      const chosen = path[i];
      if (!chosen) {
        out.tristimulus[i * 3] = 1;
        out.noisiness[i] = 1;
        continue;
      }
      const explained = this.explain(row.tones, chosen.bin);
      out.tonalness[i] = explained.tonalness;
      out.noisiness[i] = explained.noisiness;
      out.pitch[i] = chosen.midi;
      out.tristimulus.set(explained.tristimulus, i * 3);
    }
    return out;
  }

  /** How much of the loudness the harmonic series accounts for, and how. */
  private explain(tones: Float32Array, bin: number) {
    const { binCount } = this.layout;
    const groups = [0, 0, 0];
    let peaks = 0;
    let valleys = 0;
    let n = 0;
    for (let h = 0; h < 8; h++) {
      const at = bin + this.offsets[h];
      if (at >= binCount - 1) break;
      const partial = Math.max(tones[at - 1] ?? 0, tones[at], tones[at + 1]);
      groups[h === 0 ? 0 : h < 4 ? 1 : 2] += partial;
      // Contrast is only measurable while neighbours are resolved.
      if (h < 5) {
        const next = bin + this.offsets[h + 1];
        const middle = Math.round((at + next) / 2);
        if (middle >= binCount) break;
        peaks += partial;
        valleys += Math.min(
          tones[middle - 1],
          tones[middle],
          tones[middle + 1],
        );
        n++;
      }
    }
    const sum = groups[0] + groups[1] + groups[2] || 1;
    const contrast = n > 0 && peaks > 0 ? 1 - valleys / peaks : 0;
    return {
      tonalness: clamp01((contrast - 0.3) / 0.4),
      noisiness: 1 - contrast,
      tristimulus: groups.map((g) => g / sum),
    };
  }
}

/**
 * Viterbi over the per-frame candidates. Costs a jump by its size, so an
 * isolated octave error loses to staying put, while a real leap (which
 * persists) pays the cost once.
 */
export function trackPitch(frames: Candidate[][]): (Candidate | null)[] {
  const count = frames.length;
  const result: (Candidate | null)[] = new Array(count).fill(null);
  let start = 0;
  while (start < count) {
    if (frames[start].length === 0) {
      start++;
      continue;
    }
    let end = start;
    while (end < count && frames[end].length > 0) end++;
    const back: number[][] = [];
    let scores: number[] = [];
    for (let i = start; i < end; i++) {
      const frame = frames[i];
      const top = frame[0].salience;
      const next: number[] = [];
      const from: number[] = [];
      for (let c = 0; c < frame.length; c++) {
        const local = frame[c].salience / top;
        let best = 0;
        let bestAt = -1;
        if (i > start) {
          best = -Infinity;
          for (let p = 0; p < scores.length; p++) {
            const jump = Math.abs(frame[c].midi - frames[i - 1][p].midi);
            const score = scores[p] - Math.min(1.1, jump * 0.09);
            if (score > best) {
              best = score;
              bestAt = p;
            }
          }
        }
        next.push(best + local);
        from.push(bestAt);
      }
      scores = next;
      back.push(from);
    }
    let at = scores.indexOf(Math.max(...scores));
    for (let i = end - 1; i >= start; i--) {
      result[i] = frames[i][at];
      at = back[i - start][at];
    }
    start = end;
  }
  return result;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? clamp(v, 0, 1) : 0;
}

/** Share of an attack's loudness still there 125 ms later. */
const PERCUSSIVE_REMAINDER = 0.35;

/**
 * Fallback for when no instrument label exists yet: percussion arrives in
 * attacks and is mostly gone an eighth of a second later. Tonalness cannot
 * answer this, since a kick or a snare shell does ring at a pitch.
 */
export function isPercussive(features: PerceptualFeatures): boolean {
  const { loudness, attack, count, hop } = features;
  const later = Math.round(0.125 / hop) + 1;
  let peak = 0;
  for (const value of loudness) if (value > peak) peak = value;
  let attacks = 0;
  let remaining = 0;
  for (let i = 0; i < count - later; i++) {
    if (attack[i] < 0.5 || loudness[i] < 0.3 * peak) continue;
    attacks++;
    remaining += loudness[i + later] / loudness[i + 1];
  }
  return attacks > 2 && remaining / attacks < PERCUSSIVE_REMAINDER;
}
