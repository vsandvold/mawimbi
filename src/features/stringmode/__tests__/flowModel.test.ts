import { describe, expect, it } from 'vitest';
import { STRING_MODE } from '../flowParams';
import { buildEchoLines, heldPitches } from '../echoes';
import { CH, CHANNELS, DEFAULT_LINE_OPTIONS, type FlowLine } from '../flowLine';
import { buildVoiceLines, voiceGain } from '../voices';

/** A take with the given [pitch or null, frames] stretches, all audible. */
function lineOf(stretches: [number | null, number][]): FlowLine {
  const pitches = stretches.flatMap(([p, n]) =>
    new Array<number | null>(n).fill(p),
  );
  const data = new Float32Array(pitches.length * CHANNELS);
  pitches.forEach((p, i) => {
    data[i * CHANNELS + CH.pitch] = p ?? 60;
    data[i * CHANNELS + CH.loudness] = p === null ? 0 : 0.8;
    data[i * CHANNELS + CH.tonalness] = p === null ? 0 : 1;
  });
  return { hop: 0.025, count: pitches.length, data };
}
const at = (line: FlowLine, frame: number, channel: number) =>
  line.data[frame * CHANNELS + channel];

describe('echoes', () => {
  const options = { echoTime: 1 };

  it('leaves a past pitch where it was, fading', () => {
    const line = lineOf([
      [60, 20],
      [67, 60],
    ]);
    const echo = buildEchoLines(line, options)[0];
    expect(at(echo, 10, CH.loudness)).toBe(0); // not while it still sounds
    expect(at(echo, 25, CH.pitch)).toBeCloseTo(60);
    expect(at(echo, 45, CH.pitch)).toBeCloseTo(60); // it does not move
    expect(at(echo, 45, CH.loudness)).toBeLessThan(at(echo, 25, CH.loudness));
    expect(at(echo, 65, CH.loudness)).toBe(0);
  });

  it('never cuts an echo off mid-fade when notes come fast', () => {
    const line = lineOf(
      [60, 64, 67, 72, 67, 64, 60, 64].map((p) => [p, 6] as [number, number]),
    );
    for (const echo of buildEchoLines(line, options)) {
      for (let f = 1; f < line.count; f++) {
        const moved =
          at(echo, f, CH.pitch) !== at(echo, f - 1, CH.pitch) &&
          at(echo, f, CH.loudness) > 0;
        if (moved) expect(at(echo, f - 1, CH.loudness)).toBeLessThan(0.05);
      }
    }
  });

  it('treats vibrato as one held note', () => {
    const line = lineOf([[60, 40]]);
    for (let i = 0; i < 40; i++) {
      line.data[i * CHANNELS + CH.pitch] = 60 + 0.4 * Math.sin(i * 0.9);
    }
    expect(heldPitches(line)).toHaveLength(1);
  });
});

describe('settled look', () => {
  it('puts the playhead a quarter in from the right', () => {
    expect(STRING_MODE.now).toBe(0.75);
  });

  it('is short enough to rest between notes, with a faint wire ahead', () => {
    // A screen of travel longer than a typical note turns into a timeline.
    expect(STRING_MODE.travel * 2 * STRING_MODE.now).toBeLessThanOrEqual(0.8);
    expect(STRING_MODE.wire).toBeLessThan(0.5);
  });

  it('has only finite parameters', () => {
    expect(Object.values(STRING_MODE).every(Number.isFinite)).toBe(true);
    expect(STRING_MODE.lightMax).toBeGreaterThan(STRING_MODE.lightMin);
  });
});

describe('voices', () => {
  it('gives the top note the main ribbon', () => {
    const count = 40;
    const features = {
      hop: 0.025,
      count,
      loudness: new Float32Array(count).fill(5),
      pitch: new Float32Array(count).fill(48),
      tonalness: new Float32Array(count).fill(1),
      noisiness: new Float32Array(count).fill(0.02),
      tristimulus: new Float32Array(count * 3).fill(1 / 3),
      sharpness: new Float32Array(count),
      regionMidi: new Float32Array(count),
      regionSpread: new Float32Array(count),
      attack: new Float32Array(count),
    };
    const lines = buildVoiceLines(
      features,
      [60, 67, 64].map((midiNote) => ({
        startTime: 0,
        endTime: 2,
        midiNote,
      })),
      5,
      DEFAULT_LINE_OPTIONS,
    );
    const pitches = lines.map((l) => l.data[20 * CHANNELS + CH.pitch]);
    expect(pitches.map(Math.round)).toEqual([67, 64, 60]);
    expect(voiceGain(0)).toBeGreaterThan(voiceGain(1));
    // Other notes are not upper partials: a soft chord is not rough.
    for (const line of lines) {
      expect(line.data[20 * CHANNELS + CH.roughness]).toBeLessThan(0.05);
    }
  });
});
