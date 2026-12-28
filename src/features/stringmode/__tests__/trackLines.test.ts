import { describe, expect, it } from 'vitest';
import { FlowLineBuilder } from '../flowLineBuilder';
import { CH, CHANNELS } from '../flowLine';
import { type PerceptualFeatures } from '../../analysis/perceptualFeatures';
import { buildTrackLines, patchFeatures, RESTING_LINES } from '../trackLines';
import { heldTone, WHOLE } from './featureFixtures';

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
      { features: heldTone(80, 60), notes: [], clips: [WHOLE] },
      PEAK,
    );
    expect(kinds(lines)).toEqual([0, 2, 2, 2, 1]);
  });

  it('draws a chord as one ribbon per voice, the lower ones fainter', () => {
    const lines = buildTrackLines(
      { features: heldTone(80, 60), notes: chord, clips: [WHOLE] },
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
      {
        features: heldTone(80, 60),
        notes: chord,
        clips: [WHOLE],
        percussive: true,
      },
      PEAK,
    );
    expect(kinds(lines)).toEqual([0]);
  });

  it('gives a narrow part a lane of at least fourteen semitones', () => {
    const { laneLow, laneHigh } = buildTrackLines(
      { features: heldTone(80, 60), notes: [], clips: [WHOLE] },
      PEAK,
    );
    expect(laneLow).toBeCloseTo(53);
    expect(laneHigh).toBeCloseTo(67);
  });

  it('widens the lane for a note that is shifted out of it', () => {
    const high = { ...WHOLE, semitones: 12 };
    const { laneLow, laneHigh } = buildTrackLines(
      { features: heldTone(80, 60), notes: [], clips: [high] },
      PEAK,
    );
    expect(laneLow).toBeLessThan(60);
    expect(laneHigh).toBeGreaterThan(72);
  });

  it('shows the previewed seconds and leaves the others', () => {
    const features = heldTone(200, 60);
    const preview = { features: heldTone(40, 72), startSeconds: 2 };
    const { parts } = buildTrackLines(
      { features, notes: [], clips: [WHOLE], percussive: false, preview },
      PEAK,
    );
    const ribbon = parts.at(-1)!.line;
    const pitchAt = (frame: number) => ribbon.data[frame * CHANNELS + CH.pitch];
    expect(pitchAt(40)).toBeCloseTo(60, 1);
    expect(pitchAt(100)).toBeCloseTo(72, 1);
    expect(pitchAt(180)).toBeCloseTo(60, 1);
  });

  describe('of a track that was cut', () => {
    const clip = (start: number, offset: number, length: number) => ({
      id: `${start}`,
      start,
      offset,
      length,
    });
    const recording = {
      ...heldTone(200, 60),
      pitch: new Float32Array(200).fill(60).fill(72, 100),
    };
    const read = (
      { parts, startTime }: ReturnType<typeof buildTrackLines>,
      time: number,
      channel: number,
    ) => {
      const { line } = parts.at(-1)!;
      const frame = Math.round((time - startTime) / line.hop) - 1;
      return line.data[frame * CHANNELS + channel];
    };

    it('draws every piece where it is played', () => {
      const lines = buildTrackLines(
        {
          features: recording,
          notes: [],
          clips: [clip(4, 3, 1), clip(6, 0, 1)],
        },
        PEAK,
      );
      expect(lines.startTime).toBeCloseTo(4);
      expect(read(lines, 4.5, CH.pitch)).toBeCloseTo(72, 1);
      expect(read(lines, 5.5, CH.loudness)).toBe(0);
      expect(read(lines, 6.5, CH.pitch)).toBeCloseTo(60, 1);
      expect(read(lines, 6.5, CH.loudness)).toBe(1);
    });

    it('previews an effect wherever the previewed seconds are played', () => {
      const lines = buildTrackLines(
        {
          features: recording,
          notes: [],
          clips: [clip(1, 0, 2), clip(4, 0, 2)],
          preview: { features: heldTone(40, 65), startSeconds: 0.5 },
        },
        PEAK,
      );
      expect(read(lines, 2, CH.pitch)).toBeCloseTo(65, 1);
      expect(read(lines, 5, CH.pitch)).toBeCloseTo(65, 1);
    });

    it('still draws a chord part as one when a single note is left', () => {
      const melody = { startTime: 3, endTime: 4, midiNote: 72 };
      const sound = { features: recording, notes: [...chord, melody] };
      const whole = buildTrackLines({ ...sound, clips: [WHOLE] }, PEAK);
      const rest = buildTrackLines({ ...sound, clips: [clip(0, 3, 1)] }, PEAK);
      expect(kinds(whole)).not.toContain(0);
      expect(kinds(rest)).not.toContain(0);
      expect(read(rest, 0.5, CH.pitch)).toBeCloseTo(72, 1);
    });

    it('keeps its lane', () => {
      const lines = (clips: ReturnType<typeof clip>[]) =>
        buildTrackLines({ features: recording, notes: [], clips }, PEAK);
      const { laneLow, laneHigh } = lines([WHOLE]);
      expect(lines([clip(0, 3, 1)])).toMatchObject({ laneLow, laneHigh });
    });

    it('rests when nothing is left of it', () => {
      const sound = { features: recording, notes: [], clips: [] };
      expect(buildTrackLines(sound, PEAK)).toBe(RESTING_LINES);
    });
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
  const sound = (features: PerceptualFeatures) => ({
    features,
    notes: [],
    clips: [WHOLE],
  });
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
