import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import { MIN_EVENT_S } from '../notes/boundaries';

/** A change of pitch by this much counts as much as a full attack. */
const STEP_SEMITONES = 1;
/** Pitch is compared across this, because it glides from note to note. */
const GLIDE_S = 0.03;
/** The attack of the note itself lasts about this long. */
const OWN_ATTACK_S = 0.06;
const MIN_TONALNESS = 0.4;

/**
 * Where a note most likely consists of two: at the strongest attack or change
 * of pitch inside it. The middle, if there is none. Times are in the
 * recording. `null` if it is too short for two.
 */
export function findSplit(
  features: PerceptualFeatures,
  start: number,
  end: number,
): number | null {
  const from = start + Math.max(MIN_EVENT_S, OWN_ATTACK_S);
  const to = end - MIN_EVENT_S;
  if (to <= from) return null;
  let split = (start + end) / 2;
  let strongest = 0;
  // Frames are centred on (i + 1) * hop.
  const first = Math.ceil(from / features.hop) - 1;
  const last = Math.min(features.count, Math.floor(to / features.hop)) - 1;
  for (let i = first; i <= last; i++) {
    const strength = features.attack[i] + getPitchStep(features, i);
    if (strength <= strongest) continue;
    strongest = strength;
    split = (i + 1) * features.hop;
  }
  return Math.min(to, Math.max(from, split));
}

function getPitchStep(
  { hop, count, pitch, tonalness }: PerceptualFeatures,
  frame: number,
): number {
  const reach = Math.max(1, Math.round(GLIDE_S / hop));
  const before = Math.max(0, frame - reach);
  const after = Math.min(count - 1, frame + reach);
  const isHeld = Math.min(tonalness[before], tonalness[after]) > MIN_TONALNESS;
  const step = Math.abs(pitch[after] - pitch[before]);
  if (!isHeld || !Number.isFinite(step)) return 0;
  return Math.min(1, step / STEP_SEMITONES);
}
