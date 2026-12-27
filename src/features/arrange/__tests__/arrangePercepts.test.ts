import { describe, expect, it } from 'vitest';
import { heldTone } from '../../stringmode/__tests__/featureFixtures';
import { type PerceptualFeatures } from '../../stringmode/perceptualFeatures';
import { type Clip } from '../../tracks/clips';
import { arrangePercepts } from '../arrangePercepts';

const HOP = 0.025;
/** Ten seconds, in which every second is a semitone higher. */
const RECORDING: PerceptualFeatures = {
  ...heldTone(400, 60),
  pitch: Float32Array.from({ length: 400 }, (_, i) => 60 + Math.floor(i / 40)),
};

const clip = (
  start: number,
  offset: number,
  length: number,
  rest: Partial<Clip> = {},
): Clip => ({ id: `${start}-${offset}`, start, offset, length, ...rest });

/** What is there at a time of the song. A frame is about its own end. */
function at(clips: Clip[], time: number) {
  const { features, startTime } = arrangePercepts(RECORDING, clips);
  const frame = Math.round((time - startTime) / HOP) - 1;
  return {
    loudness: features.loudness[frame] ?? 0,
    pitch: features.pitch[frame],
  };
}

describe('arrangePercepts', () => {
  it.each([[Infinity], [10], [10.012]])(
    'leaves an uncut recording of %d s as it is, from its start on',
    (length) => {
      const { features, startTime } = arrangePercepts(RECORDING, [
        clip(3.21, 0, length),
      ]);
      expect(startTime).toBeCloseTo(3.21);
      expect(features).toEqual(RECORDING);
    },
  );

  it('is not changed by cuts alone', () => {
    const cuts = [0, 0.3333, 1.2, 1.27, 4.0101, 10];
    const pieces = cuts
      .slice(1)
      .map((end, i) => clip(cuts[i], cuts[i], end - cuts[i]));
    expect(arrangePercepts(RECORDING, pieces)).toEqual({
      features: RECORDING,
      startTime: 0,
    });
  });

  it('shows each piece where it is played, and silence in between', () => {
    const clips = [clip(2, 7, 1), clip(4.013, 1.5, 0.5)];
    expect(at(clips, 1.95).loudness).toBe(0);
    expect(at(clips, 2.05)).toEqual({ loudness: 1, pitch: 67 });
    expect(at(clips, 2.95)).toEqual({ loudness: 1, pitch: 67 });
    expect(at(clips, 3.05)).toEqual({ loudness: 0, pitch: NaN });
    expect(at(clips, 4.05)).toEqual({ loudness: 1, pitch: 61 });
    expect(at(clips, 4.47)).toEqual({ loudness: 1, pitch: 61 });
    expect(at(clips, 4.55).loudness).toBe(0);
  });

  it('keeps the three values of a frame together', () => {
    const tristimulus = new Float32Array(1200).map((_, i) => i);
    const { features } = arrangePercepts({ ...RECORDING, tristimulus }, [
      clip(0, 5, 1),
    ]);
    expect([...features.tristimulus.slice(0, 4)]).toEqual([600, 601, 602, 603]);
  });

  it('draws softer what is softer, by as much as the fader does', () => {
    expect(at([clip(0, 0, 2, { gainDb: -10 })], 1).loudness).toBeCloseTo(0.5);
  });

  it('follows the fades', () => {
    const clips = [clip(0, 0, 3, { fadeIn: 1, fadeOut: 1 })];
    // Half the level is 6 dB less.
    const half = 2 ** (-6.02 / 10);
    expect(at(clips, 0.5).loudness).toBeCloseTo(half, 3);
    expect(at(clips, 1.5).loudness).toBe(1);
    expect(at(clips, 2.5).loudness).toBeCloseTo(half, 3);
  });

  it('shows the louder of two pieces that sound together', () => {
    const quiet = clip(0, 2, 2, { gainDb: -12 });
    const loud = clip(1, 7, 0.5);
    expect(at([quiet, loud], 0.5).pitch).toBe(62);
    expect(at([quiet, loud], 1.25).pitch).toBe(67);
    expect(at([quiet, loud], 1.75).pitch).toBe(63);
  });

  it('draws a note higher that sounds higher', () => {
    const clips = [clip(0, 0, 1), clip(1, 1, 1, { semitones: 7 })];
    expect(at(clips, 0.5).pitch).toBe(60);
    expect(at(clips, 1.5).pitch).toBe(68);
    const { features } = arrangePercepts(RECORDING, clips);
    expect(features.regionMidi[60]).toBe(RECORDING.regionMidi[60] + 7);
  });

  it('follows a clip that is held longer or cut short', () => {
    const held = [clip(1, 2, 2, { stretch: 2, fadeOut: 1 })];
    expect(at(held, 1.1).pitch).toBe(62);
    expect(at(held, 2.9).pitch).toBe(62);
    expect(at(held, 3.1)).toEqual({ loudness: 1, pitch: 63 });
    expect(at(held, 4.9).loudness).toBeLessThan(0.6);
    expect(at(held, 5.1).loudness).toBe(0);
    const short = [clip(1, 8, 2, { stretch: 0.5 })];
    expect(at(short, 1.4).pitch).toBe(68);
    expect(at(short, 1.6).pitch).toBe(69);
    expect(at(short, 2)).toEqual({ loudness: 1, pitch: 69 });
  });

  it('has no frames without clips', () => {
    expect(arrangePercepts(RECORDING, []).features.count).toBe(0);
  });

  it('leaves the recording alone', () => {
    const before = RECORDING.loudness.slice();
    arrangePercepts(RECORDING, [clip(0, 5, 1, { gainDb: -6 })]);
    expect(RECORDING.loudness).toEqual(before);
  });
});
