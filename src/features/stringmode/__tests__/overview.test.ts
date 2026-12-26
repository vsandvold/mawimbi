import { describe, expect, it } from 'vitest';
import { CH, CHANNELS, type FlowLine } from '../flowLine';
import { songLight } from '../overview';

const HOP_S = 0.1;
const LOOK = { excursion: 1, thickness: 28 };
// One row for each semitone of the axis, 24 to 96.
const SIZE = { width: 4, height: 72 };
const rowOf = (midi: number) => 96 - midi;

type Frame = { loudness: number; pitch?: number; tonalness?: number };

function lineOf(frames: Frame[]): FlowLine {
  const data = new Float32Array(frames.length * CHANNELS);
  frames.forEach(({ loudness, pitch = 60, tonalness = 1 }, i) => {
    data[i * CHANNELS + CH.loudness] = loudness;
    data[i * CHANNELS + CH.pitch] = pitch;
    data[i * CHANNELS + CH.tonalness] = tonalness;
    data[i * CHANNELS + CH.spread] = 6;
  });
  return { hop: HOP_S, count: frames.length, data };
}

function lightOf(
  frames: Frame[],
  {
    startTime = 0,
    gain = 1,
    totalTime = 2,
    kind = 1 as 0 | 1,
    size = SIZE,
  } = {},
) {
  const layer = { line: lineOf(frames), startTime, gain, kind };
  const light = songLight(layer, totalTime, size, LOOK);
  const column = (x: number) =>
    Array.from({ length: size.height }, (_, y) => light[y * size.width + x]);
  return {
    columns: Array.from({ length: size.width }, (_, x) =>
      Math.max(...column(x)),
    ),
    column,
    lit: (x: number) => column(x).filter((v) => v > 0.1).length,
  };
}

const silent: Frame = { loudness: 0 };
const loud: Frame = { loudness: 1 };

describe('songLight', () => {
  it('draws a note at the height of its pitch', () => {
    const high = lightOf([{ loudness: 0.01 + 0.2, pitch: 84 }]).column(0);
    const brightest = high.indexOf(Math.max(...high));
    expect(Math.abs(brightest - rowOf(84))).toBeLessThanOrEqual(1);
  });

  it('keeps every note of a column that holds several', () => {
    const { column } = lightOf([
      { loudness: 0.5, pitch: 40 },
      { loudness: 0.5, pitch: 80 },
    ]);
    expect(column(0)[rowOf(40)]).toBeGreaterThan(0.5);
    expect(column(0)[rowOf(80)]).toBeGreaterThan(0.5);
    expect(column(0)[rowOf(60)]).toBeLessThan(0.01);
  });

  it('draws a louder sound thicker, and follows the fader', () => {
    const quiet = lightOf([{ loudness: 0.2 }]).lit(0);
    expect(lightOf([loud]).lit(0)).toBeGreaterThan(quiet);
    expect(lightOf([{ loudness: 0.2 }], { gain: 5 }).lit(0)).toBe(
      lightOf([loud]).lit(0),
    );
    expect(Math.max(...lightOf([loud], { gain: 0 }).columns)).toBe(0);
  });

  it('draws a hit as faint haze, wider than a ribbon', () => {
    const hit = { loudness: 0.5, tonalness: 0 };
    const haze = lightOf([hit], { kind: 0 });
    const ribbon = lightOf([{ loudness: 0.5 }]);
    expect(haze.lit(0)).toBeGreaterThan(ribbon.lit(0));
    expect(haze.columns[0]).toBeLessThan(ribbon.columns[0] / 2);
    expect(lightOf([hit]).columns[0]).toBe(0);
  });

  it('puts a track where it starts in the song', () => {
    const { columns } = lightOf([loud, loud], { startTime: 1 });
    expect(columns.map((v) => v > 0.5)).toEqual([false, false, true, false]);
  });

  it('leaves silence dark', () => {
    const { columns } = lightOf([...Array(10).fill(silent), loud]);
    expect(columns.map((v) => v > 0)).toEqual([false, false, true, false]);
  });

  it('leaves no gaps where the strip is finer than the analysis', () => {
    const { columns } = lightOf([loud, loud], { totalTime: 0.2 });
    expect(Math.min(...columns)).toBeGreaterThan(0.5);
  });

  it('leaves out what sounds after the end', () => {
    const { columns } = lightOf(Array(100).fill(loud), { totalTime: 1 });
    expect(columns).toHaveLength(4);
  });
});
