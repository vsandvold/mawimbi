// Where in a recording somebody sings, in pieces that Whisper can take in. It
// hears 30 s at a time, takes as long for a short piece as for a long one, and
// makes words up when it is given silence.

/** In seconds. */
export type Span = { start: number; end: number };

/** What Whisper takes in at once is 30 s. */
export const MAX_PART_S = 29;
/** A part that goes on is cut at its quietest point after this. */
const MIN_CUT_S = 18;
/** Silence that is longer than this is left out. */
const MAX_PAUSE_S = 3;
/** Consonants at both ends are quieter than what is measured. */
const MARGIN_S = 0.3;
const FRAME_S = 0.05;
/** Of the loud passages (−36 dB), so that a quiet recording counts as well. */
const RELATIVE_THRESHOLD = 0.016;
const LOUD_PERCENTILE = 0.95;
/** Below this there is only noise (−60 dB). */
const MIN_THRESHOLD = 0.001;

export function findSungParts(
  samples: Float32Array,
  sampleRate: number,
): Span[] {
  const levels = getLevels(samples, Math.round(FRAME_S * sampleRate));
  const duration = samples.length / sampleRate;
  return findRuns(levels)
    .flatMap((run) => cutRun(run, levels))
    .reduce<Span[]>(joinNear, [])
    .map(({ start, end }) => ({
      start: Math.max(0, start),
      end: Math.min(duration, end),
    }));
}

function getLevels(samples: Float32Array, size: number): Float32Array {
  const levels = new Float32Array(Math.ceil(samples.length / size));
  for (let i = 0; i < levels.length; i++) {
    const end = Math.min((i + 1) * size, samples.length);
    let sum = 0;
    for (let j = i * size; j < end; j++) sum += samples[j] * samples[j];
    levels[i] = Math.sqrt(sum / (end - i * size));
  }
  return levels;
}

/** What is louder than the threshold, with its margins. */
function findRuns(levels: Float32Array): Span[] {
  const loud = levels.slice().sort()[
    Math.floor((levels.length - 1) * LOUD_PERCENTILE)
  ];
  const threshold = Math.max(MIN_THRESHOLD, loud * RELATIVE_THRESHOLD);
  const runs: Span[] = [];
  levels.forEach((level, i) => {
    if (level < threshold) return;
    const start = i * FRAME_S - MARGIN_S;
    const end = (i + 1) * FRAME_S + MARGIN_S;
    const last = runs.at(-1);
    if (last && start <= last.end) last.end = end;
    else runs.push({ start, end });
  });
  return runs;
}

function cutRun({ start, end }: Span, levels: Float32Array): Span[] {
  const parts: Span[] = [];
  let from = start;
  while (end - from > MAX_PART_S) {
    const cut = findQuietest(levels, from + MIN_CUT_S, from + MAX_PART_S);
    parts.push({ start: from, end: cut });
    from = cut;
  }
  return [...parts, { start: from, end }];
}

function findQuietest(levels: Float32Array, from: number, to: number): number {
  const first = Math.round(from / FRAME_S);
  const last = Math.min(Math.round(to / FRAME_S), levels.length - 1);
  let quietest = last;
  for (let i = last; i >= first; i--)
    if (levels[i] < levels[quietest]) quietest = i;
  return (quietest + 0.5) * FRAME_S;
}

function joinNear(parts: Span[], next: Span): Span[] {
  const last = parts.at(-1);
  const isNear =
    last &&
    next.start - last.end <= MAX_PAUSE_S &&
    next.end - last.start <= MAX_PART_S;
  if (isNear) last.end = next.end;
  else parts.push({ ...next });
  return parts;
}
