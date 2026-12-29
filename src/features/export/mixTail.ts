import {
  MIN_EFFECT_AMOUNT,
  SPACE_DECAY_SECONDS,
  mapEchoAmount,
  type EffectAmounts,
} from '../tracks/EffectsChain';
import { type Clip } from '../tracks/clips';
import { PART_ECHO_FEEDBACK } from '../tracks/PartSends';
import { selectEchoDelaySeconds, type EchoSync } from '../tracks/echoSync';

/** The tail ends where it is this much quieter than the loudest sound. */
export const TAIL_END_DB = -60;
/**
 * Echoes are rendered until they have fallen this far. Further than the tail
 * is kept, because the echoes of a long sound add up.
 */
const LAST_ECHO_DB = -80;
/** `Tone.Reverb` starts this much later unless told otherwise. */
const SPACE_PRE_DELAY_SECONDS = 0.01;
const SPACE_SECONDS = SPACE_PRE_DELAY_SECONDS + SPACE_DECAY_SECONDS;

/** How long a track can sound on after its last sample, at the most. */
export function getMaxTailSeconds(
  { echo, space }: EffectAmounts,
  echoSync: EchoSync | null,
): number {
  let seconds = 0;
  if (echo > MIN_EFFECT_AMOUNT) {
    seconds += getEchoSeconds(mapEchoAmount(echo).feedback, echoSync);
  }
  if (space > MIN_EFFECT_AMOUNT) seconds += SPACE_SECONDS;
  return seconds;
}

/** The same for a single clip, before the effects of its track. */
export function getClipTailSeconds(
  { echo = 0, space = 0 }: Pick<Clip, 'echo' | 'space'>,
  echoSync: EchoSync | null,
): number {
  // Side by side: the echoes of a clip do not go into its reverb.
  return Math.max(
    echo > 0 ? getEchoSeconds(PART_ECHO_FEEDBACK, echoSync) : 0,
    space > 0 ? SPACE_SECONDS : 0,
  );
}

function getEchoSeconds(feedback: number, echoSync: EchoSync | null): number {
  const echoCount = Math.ceil(LAST_ECHO_DB / (20 * Math.log10(feedback)));
  // The first echo is one delay late, and the last one sounds for another.
  return (echoCount + 1) * selectEchoDelaySeconds(echoSync);
}
