import { describe, expect, it } from 'vitest';
import { atZoom, reducedMotion, STRING_MODE } from '../flowParams';
import { buildEchoLines, heldPitches } from '../echoes';
import { CH, CHANNELS, type FlowLine } from '../flowLine';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { buildTrackLines } from '../trackLines';
import {
  isChordal,
  type NoteLike,
  notePitchAt,
  voiceGain,
  withoutOvertones,
  transposeNotes,
} from '../voices';
import { WHOLE } from './featureFixtures';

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

/** Features of a sound that holds one pitch, as the sieve hears it. */
function held(pitch: number | Float32Array, count = 80) {
  return {
    hop: 0.025,
    count,
    loudness: new Float32Array(count).fill(5),
    pitch:
      typeof pitch === 'number' ? new Float32Array(count).fill(pitch) : pitch,
    tonalness: new Float32Array(count).fill(1),
    noisiness: new Float32Array(count).fill(0.02),
    tristimulus: new Float32Array(count * 3).fill(1 / 3),
    sharpness: new Float32Array(count),
    regionMidi: new Float32Array(count),
    regionSpread: new Float32Array(count),
    attack: new Float32Array(count),
  };
}
const note = (
  midiNote: number,
  startTime = 0,
  endTime = 2,
  confidence = 0.8,
  pitchBends?: number[],
) => ({ midiNote, startTime, endTime, confidence, pitchBends });
/** The ribbons of a pitched track that nobody has cut. */
const drawRibbons = (features: PerceptualFeatures, notes: NoteLike[]) =>
  buildTrackLines({ features, notes, clips: [WHOLE], percussive: false }, 5)
    .parts.filter(({ kind }) => kind === 1)
    .map(({ line }) => line);
const pitchesAt = (lines: FlowLine[], frame: number) =>
  lines.map((line) => line.data[frame * CHANNELS + CH.pitch]);

describe('voices', () => {
  it('moves the notes of a shifted track, and nothing else', () => {
    const notes = [{ startTime: 1, endTime: 2, midiNote: 60, pitchBends: [1] }];
    expect(transposeNotes(notes, -3)).toEqual([{ ...notes[0], midiNote: 57 }]);
    expect(notes[0].midiNote).toBe(60);
    expect(transposeNotes(notes, 0)).toBe(notes);
  });

  it('gives the top note of a chord the main ribbon', () => {
    const lines = drawRibbons(
      held(48),
      [60, 67, 64].map((midi) => note(midi)),
    );
    expect(pitchesAt(lines, 20).map(Math.round)).toEqual([67, 64, 60]);
    expect(voiceGain(0)).toBeGreaterThan(voiceGain(1));
    // Other notes are not upper partials: a soft chord is not rough.
    for (const line of lines) {
      expect(line.data[20 * CHANNELS + CH.roughness]).toBeLessThan(0.05);
    }
  });

  it('keeps the vibrato of a single line, which its notes do not have', () => {
    const count = 80;
    const sung = Float32Array.from(
      { length: count },
      (_, i) => 69 + 0.4 * Math.sin(2 * Math.PI * 5.4 * i * 0.025),
    );
    const lines = drawRibbons(held(sung, count), [
      note(69, 0, 1),
      note(69, 1.01, 2),
    ]);
    expect(lines).toHaveLength(1);
    const middle = Array.from({ length: 40 }, (_, i) =>
      Math.abs(pitchesAt(lines, 20 + i)[0] - 69),
    );
    expect(Math.max(...middle)).toBeGreaterThan(0.1);
    const ripple = Array.from({ length: 40 }, (_, i) =>
      Math.abs(lines[0].data[(20 + i) * CHANNELS + CH.ripple]),
    );
    expect(Math.max(...ripple)).toBeGreaterThan(0.1);
  });

  it('still draws a single line where the transcription missed a note', () => {
    const lines = drawRibbons(held(31), []);
    expect(pitchesAt(lines, 40)).toEqual([31]);
  });

  it('is not fooled by ringing notes that the transcription splits', () => {
    // A plucked arpeggio: each new note makes Basic Pitch restart the others.
    const notes = [
      note(60, 0, 0.5),
      note(60, 0.51, 1),
      note(64, 0.5, 1),
      note(60, 1.01, 2),
      note(64, 1.01, 2),
      note(67, 1, 2),
    ];
    expect(isChordal(notes)).toBe(false);
    expect(drawRibbons(held(60), notes)).toHaveLength(1);
  });

  it('does not take an overtone for the top voice', () => {
    const chord = [note(55), note(60), note(64)];
    const ghosts = [note(72, 0, 2, 0.36), note(79, 0, 2, 0.34)];
    const lines = drawRibbons(held(48), [...chord, ...ghosts]);
    expect(pitchesAt(lines, 40).map(Math.round)).toEqual([64, 60, 55]);
    // A real octave is about as sure as the note below it, and stays.
    expect(withoutOvertones([note(60), note(72, 0, 2, 0.7)])).toHaveLength(2);
  });

  it('reads pitch bends as thirds of a semitone around bin 1', () => {
    const bent = (bends: number[]) => note(60, 0, 1, 0.8, bends);
    expect(notePitchAt(bent([1, 1]), 0.5)).toBeCloseTo(60);
    expect(notePitchAt(bent([4, 4]), 0.5)).toBeCloseTo(61);
    expect(notePitchAt(bent([-2, -2]), 0.5)).toBeCloseTo(59);
    // Further out it has jumped to the contour of another note.
    expect(notePitchAt(bent([-8, -8]), 0.5)).toBeCloseTo(60);
    expect(notePitchAt(note(60), 0.5)).toBe(60);
  });
});

describe('zoom and reduced motion', () => {
  it('leaves the settled look alone at the default zoom', () => {
    expect(atZoom(STRING_MODE, 1)).toEqual(STRING_MODE);
  });

  it('shows more history zoomed out, but never enough to scroll', () => {
    const widest = atZoom(STRING_MODE, 50 / 200);
    const closest = atZoom(STRING_MODE, 800 / 200);
    expect(widest.travel).toBeGreaterThan(STRING_MODE.travel);
    expect(closest.travel).toBeLessThan(STRING_MODE.travel);
    // Measured: 35 % slide share at 1 s, 61 % at 2 s.
    expect(widest.travel).toBeLessThanOrEqual(1);
  });

  it('lets nothing travel under reduced motion', () => {
    const still = reducedMotion(STRING_MODE);
    expect(still.travel).toBe(0);
    for (const key of ['flare', 'pulse', 'ripple', 'simmer'] as const) {
      expect(still[key]).toBe(0);
    }
    expect({ ...STRING_MODE, ...still }).toEqual(still);
    expect(still.weld).toBe(STRING_MODE.weld);
  });
});
