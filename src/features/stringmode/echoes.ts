// Memory without a timeline.
//
// A scrolling past shows memory by moving it away. Here nothing moves: when
// the string leaves a pitch, a faint copy of it stays where it was and fades.
//
// Each output has the shape of a ribbon line, so the renderer draws it as
// one more still string. Computed once per track.

import { CH, CHANNELS, type FlowLine } from './flowLine';

export type EchoOptions = { echoTime: number };

/** Past positions that can be visible at once. */
export const ECHO_SLOTS = 3;

export type Held = { start: number; end: number; pitch: number; loud: number };

const MIN_HELD_S = 0.07;
const SAME_PITCH = 0.7; // semitones; vibrato must not split a note
const AUDIBLE = 0.06;

/** Stretches where the line holds one pitch, in frames. */
export function heldPitches(line: FlowLine): Held[] {
  const { data, count, hop } = line;
  const held: Held[] = [];
  const least = Math.max(2, Math.round(MIN_HELD_S / hop));
  let i = 0;
  while (i < count) {
    const heard = (f: number) =>
      data[f * CHANNELS + CH.loudness] > AUDIBLE &&
      data[f * CHANNELS + CH.tonalness] > 0.4;
    if (!heard(i)) {
      i++;
      continue;
    }
    const start = i;
    let sum = 0;
    let loud = 0;
    while (i < count && heard(i)) {
      const pitch = data[i * CHANNELS + CH.pitch];
      if (i > start && Math.abs(pitch - sum / (i - start)) > SAME_PITCH) break;
      sum += pitch;
      loud = Math.max(loud, data[i * CHANNELS + CH.loudness]);
      i++;
    }
    if (i - start >= least) {
      held.push({ start, end: i, pitch: sum / (i - start), loud });
    }
    if (i === start) i++;
  }
  return held;
}

export function buildEchoLines(
  line: FlowLine,
  { echoTime }: EchoOptions,
): FlowLine[] {
  const { count, hop } = line;
  const held = heldPitches(line);
  const blank = (): FlowLine => ({
    hop,
    count,
    data: Float32Array.from(line.data, (v, i) =>
      i % CHANNELS === CH.loudness ? 0 : v,
    ),
  });
  const past = Array.from({ length: ECHO_SLOTS }, blank);

  held.forEach((note, n) => {
    // Fade out completely before this slot is needed again, so no echo is
    // ever cut off mid-fade.
    const replacedAt = held[n + ECHO_SLOTS]?.end ?? Infinity;
    const life = Math.min(echoTime / hop, replacedAt - note.end);
    const slot = past[n % ECHO_SLOTS].data;
    for (let f = note.end; f < Math.min(count, note.end + life); f++) {
      const left = 1 - (f - note.end) / life;
      const rise = Math.min(1, (f - note.end + 1) / 3);
      slot[f * CHANNELS + CH.pitch] = note.pitch;
      slot[f * CHANNELS + CH.loudness] = note.loud * left * left * rise;
    }
  });
  return past;
}
