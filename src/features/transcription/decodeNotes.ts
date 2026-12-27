// From what the Basic Pitch model reports to notes. The rules are those of the
// library's `outputToNotesPoly`, with the same result to the last digit. That
// one looks through the whole recording again for every note, which took 39 s
// for four minutes of chords, and would take them twice: notes are decoded
// once for the picture and once, stricter, for one line at a time.

/** One row per model frame, one column per semitone from A0. From 0 to 1. */
type Activations = number[][];

export type ModelOutput = { frames: Activations; onsets: Activations };

export type DecodedNote = {
  startFrame: number;
  durationFrames: number;
  pitchMidi: number;
  amplitude: number;
};

export type DecodeOptions = {
  /** How sure the model has to be that a note begins. */
  onsetThreshold: number;
  /** A note has to be longer than this. */
  minFrames: number;
};

const FIRST_MIDI = 21;
/** B0, the lowest string of a five-string bass. */
export const LOWEST_MIDI = 23;
/** G sharp 6 */
export const HIGHEST_MIDI = 92;
/** How sure the model has to be that a note still sounds. */
const FRAME_THRESHOLD = 0.3;
/** A note goes on through a dip that is shorter than this, in frames. */
const DIP_FRAMES = 11;
/** A sudden rise counts as a beginning too. It is measured over this many. */
const RISE_FRAMES = 2;

/** Notes by their beginnings, last first, and then those without a clear one. */
export function decodeNotes(
  output: ModelOutput,
  { onsetThreshold, minFrames }: DecodeOptions,
): DecodedNote[] {
  if (output.frames.length === 0) return [];
  const frames = withinRange(output.frames);
  const onsets = withRises(withinRange(output.onsets), frames);
  const unclaimed = frames.map((row) => [...row]);
  return [
    ...notesFromOnsets(frames, onsets, unclaimed, onsetThreshold, minFrames),
    ...notesFromEnergy(frames, unclaimed, minFrames),
  ];
}

function notesFromOnsets(
  frames: Activations,
  onsets: Activations,
  unclaimed: Activations,
  threshold: number,
  minFrames: number,
): DecodedNote[] {
  const last = frames.length - 1;
  const notes: DecodedNote[] = [];
  for (let start = last - 1; start >= 0; start--) {
    for (let key = onsets[start].length - 1; key >= 0; key--) {
      const onset = onsets[start][key];
      const isPeak =
        onset > (onsets[start - 1]?.[key] ?? -Infinity) &&
        onset > onsets[start + 1][key];
      if (!isPeak || onset <= threshold) continue;

      let end = start + 1;
      let dip = 0;
      while (end < last && dip < DIP_FRAMES) {
        dip = unclaimed[end][key] < FRAME_THRESHOLD ? dip + 1 : 0;
        end++;
      }
      end -= dip;
      if (end - start <= minFrames) continue;
      for (let i = start; i < end; i++) claim(unclaimed[i], key);
      notes.push(createNote(frames, key, start, end));
    }
  }
  return notes;
}

/** What no beginning explains, from the surest moment in both directions. */
function notesFromEnergy(
  frames: Activations,
  unclaimed: Activations,
  minFrames: number,
): DecodedNote[] {
  const last = frames.length - 1;
  const notes: DecodedNote[] = [];
  // Energy is only ever taken away, so the order holds until the end.
  for (const [middle, key] of surestFirst(unclaimed)) {
    if (unclaimed[middle][key] === 0) continue;
    unclaimed[middle][key] = 0;

    let end = middle + 1;
    let dip = 0;
    while (end < last && dip < DIP_FRAMES) {
      dip = unclaimed[end][key] < FRAME_THRESHOLD ? dip + 1 : 0;
      claim(unclaimed[end], key);
      end++;
    }
    end -= 1 + dip;

    let start = middle - 1;
    dip = 0;
    while (start > 0 && dip < DIP_FRAMES) {
      dip = unclaimed[start][key] < FRAME_THRESHOLD ? dip + 1 : 0;
      claim(unclaimed[start], key);
      start--;
    }
    start += 1 + dip;

    if (end - start > minFrames) {
      notes.push(createNote(frames, key, start, end));
    }
  }
  return notes;
}

/** Of equal ones, the earliest, and of those the highest. */
function surestFirst(energy: Activations): [number, number][] {
  const cells: [number, number][] = [];
  energy.forEach((row, frame) =>
    row.forEach((value, key) => {
      if (value > FRAME_THRESHOLD) cells.push([frame, key]);
    }),
  );
  return cells.sort(
    ([frameA, keyA], [frameB, keyB]) =>
      energy[frameB][keyB] - energy[frameA][keyA] ||
      frameA - frameB ||
      keyB - keyA,
  );
}

/** A note is also seen in the keys beside it. */
function claim(row: number[], key: number): void {
  row[key] = 0;
  if (key > 0) row[key - 1] = 0;
  if (key < row.length - 1) row[key + 1] = 0;
}

function createNote(
  frames: Activations,
  key: number,
  start: number,
  end: number,
): DecodedNote {
  let sum = 0;
  for (let i = start; i < end; i++) sum += frames[i][key];
  return {
    startFrame: start,
    durationFrames: end - start,
    pitchMidi: key + FIRST_MIDI,
    amplitude: sum / (end - start),
  };
}

function withinRange(rows: Activations): Activations {
  const lowest = LOWEST_MIDI - FIRST_MIDI;
  const highest = HIGHEST_MIDI - FIRST_MIDI;
  return rows.map((row) =>
    row.map((value, key) => (key < lowest || key > highest ? 0 : value)),
  );
}

/** The model misses some beginnings that show as a sudden rise. */
function withRises(onsets: Activations, frames: Activations): Activations {
  const rises = frames.map((row, i) =>
    row.map((value, key) =>
      i < RISE_FRAMES
        ? 0
        : Math.max(
            0,
            Math.min(value - frames[i - 1][key], value - frames[i - 2][key]),
          ),
    ),
  );
  const highestOnset = maximum(onsets);
  const highestRise = maximum(rises);
  if (highestRise === 0) return onsets;
  return onsets.map((row, i) =>
    row.map((value, key) =>
      Math.max(value, (highestOnset * rises[i][key]) / highestRise),
    ),
  );
}

function maximum(rows: Activations): number {
  return rows.reduce((highest, row) => Math.max(highest, ...row), 0);
}
