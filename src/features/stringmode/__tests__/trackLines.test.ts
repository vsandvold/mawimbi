import { describe, expect, it } from 'vitest';
import { FlowLineBuilder } from '../flowLineBuilder';
import { CH, CHANNELS } from '../flowLine';
import { type PerceptualFeatures } from '../perceptualFeatures';
import { buildTrackLines, patchFeatures, RESTING_LINES } from '../trackLines';
import { heldTone } from './featureFixtures';

const PEAK = 1;
const chord = [60, 64, 67].map((midiNote) => ({
  startTime: 0,
  endTime: 2,
  midiNote,
}));
const kinds = ({ parts }: ReturnType<typeof buildTrackLines>) =>
  parts.map(({ kind }) => kind);

describe('buildTrackLines', () => {
  it('draws one line as haze, echoes and ribbon, in that order', () => {
    const lines = buildTrackLines(
      { features: heldTone(80, 60), notes: [] },
      PEAK,
    );
    expect(kinds(lines)).toEqual([0, 2, 2, 2, 1]);
  });

  it('draws a chord as one ribbon per voice, the lower ones fainter', () => {
    const lines = buildTrackLines(
      { features: heldTone(80, 60), notes: chord },
      PEAK,
    );
    expect(kinds(lines).filter((kind) => kind === 1).length).toBeGreaterThan(1);
    expect(kinds(lines)).not.toContain(0);
    const shares = lines.parts.map(({ share }) => share);
    expect(shares[0]).toBe(1);
    expect(shares.at(-1)).toBe(0.5);
  });

  it('draws percussion as haze alone, whatever the transcription heard', () => {
    const lines = buildTrackLines(
      { features: heldTone(80, 60), notes: chord, percussive: true },
      PEAK,
    );
    expect(kinds(lines)).toEqual([0]);
  });

  it('gives a narrow part a lane of at least fourteen semitones', () => {
    const { laneLow, laneHigh } = buildTrackLines(
      { features: heldTone(80, 60), notes: [] },
      PEAK,
    );
    expect(laneLow).toBeCloseTo(53);
    expect(laneHigh).toBeCloseTo(67);
  });

  it('shows the previewed seconds and leaves the others', () => {
    const features = heldTone(200, 60);
    const preview = { features: heldTone(40, 72), startSeconds: 2 };
    const { parts } = buildTrackLines(
      { features, notes: [], percussive: false, preview },
      PEAK,
    );
    const ribbon = parts.at(-1)!.line;
    const pitchAt = (frame: number) => ribbon.data[frame * CHANNELS + CH.pitch];
    expect(pitchAt(40)).toBeCloseTo(60, 1);
    expect(pitchAt(100)).toBeCloseTo(72, 1);
    expect(pitchAt(180)).toBeCloseTo(60, 1);
  });

  it('rests silently at one pitch until there is something to show', () => {
    const [{ line, kind }] = RESTING_LINES.parts;
    expect(kind).toBe(1);
    expect(line.data[CH.loudness]).toBe(0);
  });
});

describe('patchFeatures', () => {
  it('neither edits the original nor grows beyond its end', () => {
    const features = heldTone(50, 60);
    const before = features.pitch.slice();
    const patch = { features: heldTone(40, 72), startSeconds: 1 };
    const patched = patchFeatures(features, patch);
    expect(features.pitch).toEqual(before);
    expect(patched.pitch).toHaveLength(50);
    expect(patched.pitch[39]).toBe(60);
    expect(patched.pitch[40]).toBe(72);
  });
});

describe('FlowLineBuilder', () => {
  const sound = (features: PerceptualFeatures) => ({ features, notes: [] });
  const ids = (built: ReturnType<FlowLineBuilder['apply']>) =>
    built.lines.map(([trackId]) => trackId);

  it('rebuilds one track alone while the loudest moment stays', () => {
    const builder = new FlowLineBuilder();
    const loud = sound(heldTone(80, 60, 1));
    const quiet = sound(heldTone(80, 64, 0.2));
    const all = builder.apply({
      changed: [
        ['loud', loud],
        ['quiet', quiet],
      ],
      removed: [],
    });
    expect(ids(all)).toEqual(['loud', 'quiet']);

    const one = builder.apply({
      changed: [['quiet', { notes: chord }]],
      removed: [],
    });
    expect(ids(one)).toEqual(['quiet']);
  });

  it('rebuilds the others when the loudest track goes', () => {
    const builder = new FlowLineBuilder();
    builder.apply({
      changed: [
        ['loud', sound(heldTone(80, 60, 1))],
        ['quiet', sound(heldTone(80, 64, 0.2))],
      ],
      removed: [],
    });
    const rest = builder.apply({
      changed: [],
      removed: ['loud'],
    });
    expect(ids(rest)).toEqual(['quiet']);
  });
});
