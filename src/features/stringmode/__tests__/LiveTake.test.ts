// Spec 010, milestone 7: a take drawn while it is being recorded.
import { describe, expect, it } from 'vitest';
import { analyseCQTMagnitudes } from '../../spectrogram/CQTAnalyser';
import {
  createPerceptualAnalyser,
  perceptHopSeconds,
} from '../../spectrogram/percepts';
import { buildFlowLine, CH, CHANNELS, type FlowLine } from '../flowLine';
import { LiveTake } from '../LiveTake';

const SAMPLE_RATE = 44100;
const HOP = perceptHopSeconds(SAMPLE_RATE);
const PARTIALS = [1, 0.5, 0.25, 0.12];
const PROJECT_PEAK = 1;
/** Half the longest kernel plus the way to the main thread. */
const DELAY_S = 0.06;

type Note = { midi: number; seconds: number };

describe('LiveTake', () => {
  it('shows the right pitch within 100 ms of an onset', () => {
    const melody = [50, 57, 45, 62, 69];
    const noteSeconds = 0.5;
    const frames = magnitudesOf(
      melody.map((midi) => ({ midi, seconds: noteSeconds })),
    );
    const take = createTake();
    const heard = frames.map((magnitudes, frame) => {
      feed(take, [magnitudes], frame);
      return newest(take.line);
    });
    melody.forEach((midi, i) => {
      const settled = Math.ceil((i * noteSeconds + 0.1) / HOP);
      const end = Math.floor(((i + 1) * noteSeconds - 0.05) / HOP);
      for (let frame = settled; frame < end; frame++) {
        expect(Math.abs(heard[frame] - midi), `note ${i}`).toBeLessThan(0.5);
      }
    });
  });

  it('matches the finished ribbon from 0.2 s back', () => {
    const frames = magnitudesOf(
      [50, 57, 45, 62, 69, 60].map((midi) => ({ midi, seconds: 0.4 })),
    );
    const analyser = createPerceptualAnalyser(SAMPLE_RATE);
    frames.forEach((magnitudes) => analyser.push(magnitudes));
    const whole = buildFlowLine(analyser.finish(), PROJECT_PEAK);

    const take = createTake();
    const back = Math.round(0.2 / HOP);
    const differences: number[] = [];
    frames.forEach((magnitudes, frame) => {
      feed(take, [magnitudes], frame);
      if (frame < 2 * back) return;
      const live = pitchAt(take.line, take.line.count - 1 - back);
      const finished = pitchAt(whole, frame - back);
      differences.push(Math.abs(live - finished));
    });
    expect(Math.max(...differences)).toBeLessThan(0.1);
  });

  it('rolls over a long take without growing', () => {
    const second = magnitudesOf([{ midi: 60, seconds: 1 }]);
    const take = createTake();
    const { data, count } = take.line;
    for (let frame = 0; frame < 1000; frame++) {
      feed(take, [second[frame % second.length]], frame);
    }
    expect(take.line.data).toBe(data);
    expect(take.line.count).toBe(count);
    expect(count * HOP).toBeCloseTo(4, 1);
  });

  it('puts every frame at the time it was played', () => {
    const frames = magnitudesOf([{ midi: 60, seconds: 6 }]);
    const take = createTake();
    frames.forEach((magnitudes, frame) => feed(take, [magnitudes], frame));
    // The newest frame meets the beam when it arrives.
    const newestAt = take.startTime + take.line.count * HOP;
    expect(newestAt).toBeCloseTo(frames.length * HOP + DELAY_S, 5);
  });

  it('does not jump when frames arrive late and in groups', () => {
    const frames = magnitudesOf([{ midi: 60, seconds: 3 }]);
    const take = createTake();
    const offsets: number[] = [];
    for (let frame = 0; frame < frames.length; frame += 4) {
      const group = frames.slice(frame, frame + 4);
      feed(take, group, frame);
      offsets.push(take.startTime - (frame + group.length) * HOP);
    }
    const spread = Math.max(...offsets) - Math.min(...offsets);
    expect(spread).toBeLessThan(1e-6);
  });

  it('is drawn as loud as the finished take will be', () => {
    const frames = magnitudesOf([{ midi: 60, seconds: 1 }]);
    const loudnessBeside = (projectPeak: number) => {
      const take = new LiveTake(SAMPLE_RATE);
      take.projectPeak = projectPeak;
      const silence = new Float32Array(frames[0].length);
      feed(take, [silence], 0);
      frames.forEach((magnitudes, i) => feed(take, [magnitudes], i + 1));
      return take.line.data[(take.line.count - 10) * CHANNELS + CH.loudness];
    };
    // The loudest sound of a quiet project is full, silence before it or not.
    expect(loudnessBeside(0.2)).toBeGreaterThan(0.9);
    expect(loudnessBeside(100)).toBeLessThan(0.2);
  });

  it('starts over after frames were lost', () => {
    const low = magnitudesOf([{ midi: 45, seconds: 1 }]);
    const high = magnitudesOf([{ midi: 69, seconds: 1 }]);
    const take = createTake();
    low.forEach((magnitudes, frame) => feed(take, [magnitudes], frame));
    high.forEach((magnitudes, i) => feed(take, [magnitudes], 500 + i));
    const beforeTheGap = take.line.count - high.length - 20;
    expect(take.line.data[beforeTheGap * CHANNELS + CH.loudness]).toBe(0);
    expect(newest(take.line)).toBeCloseTo(69, 0);
  });
});

function createTake(): LiveTake {
  const take = new LiveTake(SAMPLE_RATE);
  take.projectPeak = PROJECT_PEAK;
  return take;
}

/** Frames from `first` on, arriving together right after the last of them. */
function feed(take: LiveTake, group: Float32Array[], first: number): void {
  const now = (first + group.length) * HOP + DELAY_S;
  take.push(
    group.map((magnitudes, i) => ({ frame: first + i, magnitudes })),
    { engineTime: now, drawnTime: now },
  );
}

const pitchAt = (line: FlowLine, frame: number) =>
  line.data[frame * CHANNELS + CH.pitch];
const newest = (line: FlowLine) => pitchAt(line, line.count - 1);

function magnitudesOf(notes: Note[]): Float32Array[] {
  const signal = notes.flatMap(({ midi, seconds }) => {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    return Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, i) =>
      PARTIALS.reduce(
        (sum, level, h) =>
          sum +
          0.3 *
            level *
            Math.sin((2 * Math.PI * hz * (h + 1) * i) / SAMPLE_RATE),
        0,
      ),
    );
  });
  const frames: Float32Array[] = [];
  analyseCQTMagnitudes(
    [Float32Array.from(signal)],
    SAMPLE_RATE,
    signal.length,
    (magnitudes) => frames.push(magnitudes.slice()),
  );
  return frames;
}
