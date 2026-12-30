// Lays out what a recording looks like by the clips of its track (spec 013,
// decision 5). Runs in the line worker.

import { type PerceptualFeatures } from '../analysis/perceptualFeatures';
import { loudnessFactor } from '../tracks/loudnessFactor';
import { type CurvePoint, getLevelAt } from '../tracks/curves';
import { type Clip, getClipEnd } from '../tracks/clips';

/** Rounding must not move an edge by a whole frame. */
const ROUNDING = 1e-6;
const NOTHING = -1;

type Series = Exclude<keyof PerceptualFeatures, 'hop' | 'count'>;

/** What the analysis finds in silence. */
const SILENT_FRAME: Record<Series, readonly number[]> = {
  loudness: [0],
  pitch: [Number.NaN],
  tonalness: [0],
  noisiness: [1],
  tristimulus: [1, 0, 0],
  sharpness: [0],
  regionMidi: [60],
  regionSpread: [0],
  attack: [0],
};

type ArrangedPercepts = {
  features: PerceptualFeatures;
  /** Where in the song the first frame begins. */
  startTime: number;
};

export function arrangePercepts(
  recording: PerceptualFeatures,
  clips: readonly Clip[],
  /** Its fades, and those of the mix. */
  curves: readonly (readonly CurvePoint[])[] = [],
): ArrangedPercepts {
  const { hop } = recording;
  // On the frames of the first clip, so that a cut alone changes nothing.
  const [first] = clips;
  const framesBefore = first ? Math.floor(first.offset / hop + ROUNDING) : 0;
  const startTime = first ? first.start - first.offset + framesBefore * hop : 0;
  const pieces = clips.map((clip) => toPiece(clip, recording, startTime));
  const count = pieces.reduce((max, { to }) => Math.max(max, to), 0);

  // The louder one is what one follows where two sound together.
  const source = new Int32Array(count).fill(NOTHING);
  const loudness = new Float32Array(count);
  const semitones = new Float32Array(count);
  for (const piece of pieces) {
    const { clip, from, to } = piece;
    for (let i = from; i < to; i++) {
      const time = startTime + (i + 1) * hop - clip.start;
      const frame = Math.min(getSourceFrame(piece, i), recording.count - 1);
      const loud = recording.loudness[frame] * getFactor(clip, time);
      if (source[i] !== NOTHING && loud <= loudness[i]) continue;
      source[i] = frame;
      loudness[i] = loud;
      semitones[i] = clip.semitones ?? 0;
    }
  }

  for (const points of curves.filter(({ length }) => length > 0)) {
    for (let i = 0; i < count; i++) {
      const level = getLevelAt(points, startTime + (i + 1) * hop);
      loudness[i] *= loudnessFactor(20 * Math.log10(level));
    }
  }

  const arranged = { ...recording, count };
  for (const key of Object.keys(SILENT_FRAME) as Series[]) {
    arranged[key] = pick(recording[key], source, SILENT_FRAME[key]);
  }
  for (const key of ['pitch', 'regionMidi'] as const) {
    arranged[key].forEach((midi, i) => {
      arranged[key][i] = midi + semitones[i];
    });
  }
  return { features: { ...arranged, loudness }, startTime };
}

/** `shift` is the frame of the recording that belongs to frame 0 of the song. */
type Piece = { clip: Clip; from: number; to: number; shift: number };

/** Which frame of the recording is seen at frame `i` of the song. */
function getSourceFrame({ clip, shift }: Piece, i: number): number {
  return shift + Math.round(i / (clip.stretch ?? 1));
}

/** A frame is about the moment at its end, as the analysis takes them. */
function toPiece(
  clip: Clip,
  { hop, count }: PerceptualFeatures,
  startTime: number,
): Piece {
  const toFrame = (time: number) =>
    Math.floor((time - startTime) / hop + ROUNDING);
  const { start, offset, stretch = 1 } = clip;
  const shift = Math.round(((startTime - start) / stretch + offset) / hop);
  return {
    clip,
    from: Math.max(toFrame(start), Math.ceil(-shift * stretch)),
    to: Math.min(
      toFrame(getClipEnd(clip)),
      Math.ceil((count - shift) * stretch),
    ),
    shift,
  };
}

/** By how much a clip is louder at a time after its beginning. */
function getFactor(
  { length, stretch = 1, fadeIn = 0, fadeOut = 0, gainDb = 0 }: Clip,
  time: number,
): number {
  const level = Math.min(
    1,
    fadeIn > 0 ? time / fadeIn : 1,
    fadeOut > 0 ? (length * stretch - time) / fadeOut : 1,
  );
  return loudnessFactor(gainDb + 20 * Math.log10(Math.max(0, level)));
}

function pick(
  series: Float32Array,
  source: Int32Array,
  silence: readonly number[],
): Float32Array {
  const perFrame = silence.length;
  const picked = new Float32Array(source.length * perFrame);
  source.forEach((frame, i) => {
    for (let n = 0; n < perFrame; n++) {
      picked[i * perFrame + n] =
        frame === NOTHING ? silence[n] : series[frame * perFrame + n];
    }
  });
  return picked;
}
