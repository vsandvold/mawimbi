// How well found notes agree with notes that people wrote down. The same rules
// as in the field's own `mir_eval`, so that numbers can be compared.

export type Note = { start: number; end: number; midi: number };

export type Score = { precision: number; recall: number; f: number };

/** A beginning this far off still counts, in seconds. */
const TOLERANCE_S = 0.05;
const PITCH_TOLERANCE = 0.5;
/** People write down slips of a few milliseconds, which are no notes. */
const MIN_LENGTH_S = 0.01;

/** Each note counts if it begins at the right time with the right pitch. */
export function scoreNotes(written: Note[], found: Note[]): Score {
  const isRight = (a: Note, b: Note) =>
    isAtOnce(a.start, b.start) && Math.abs(a.midi - b.midi) <= PITCH_TOLERANCE;
  return score(written.filter(isNote), found.filter(isNote), isRight);
}

/** Chords and hits count once, however many notes begin in them. */
export function scoreBeginnings(written: Note[], found: number[]): Score {
  return score(firstOfEach(written.map(({ start }) => start)), found, isAtOnce);
}

export function meanScore(scores: Score[]): Score {
  const mean = (key: keyof Score) =>
    scores.reduce((sum, score) => sum + score[key], 0) / scores.length;
  return { precision: mean('precision'), recall: mean('recall'), f: mean('f') };
}

function isNote({ start, end }: Note): boolean {
  return end - start > MIN_LENGTH_S;
}

function isAtOnce(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOLERANCE_S;
}

function firstOfEach(times: number[]): number[] {
  const firsts: number[] = [];
  for (const time of times.toSorted((a, b) => a - b)) {
    if (!firsts.length || time - firsts.at(-1)! > TOLERANCE_S) {
      firsts.push(time);
    }
  }
  return firsts;
}

function score<T>(
  written: T[],
  found: T[],
  isRight: (written: T, found: T) => boolean,
): Score {
  const candidates = written.map((a) =>
    found.flatMap((b, i) => (isRight(a, b) ? [i] : [])),
  );
  const right = countPairs(candidates);
  const precision = found.length > 0 ? right / found.length : 0;
  const recall = written.length > 0 ? right / written.length : 0;
  const sum = precision + recall;
  return { precision, recall, f: sum > 0 ? (2 * precision * recall) / sum : 0 };
}

/**
 * The most pairs that can be made if each is used once. Taking the nearest
 * first would sometimes leave out one that has no other partner.
 */
function countPairs(candidates: number[][]): number {
  const partnerOf = new Map<number, number>();
  const findPartner = (a: number, seen: Set<number>): boolean => {
    for (const b of candidates[a]) {
      if (seen.has(b)) continue;
      seen.add(b);
      const rival = partnerOf.get(b);
      if (rival === undefined || findPartner(rival, seen)) {
        partnerOf.set(b, a);
        return true;
      }
    }
    return false;
  };
  return candidates.filter((_, a) => findPartner(a, new Set())).length;
}
