import {
  MIN_EFFECT_AMOUNT,
  SPACE_DECAY_SECONDS,
  mapEchoAmount,
  type EffectAmounts,
} from '../tracks/EffectsChain';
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

/** How long a track can sound on after its last sample, at the most. */
export function getMaxTailSeconds(
  { echo, space }: EffectAmounts,
  echoSync: EchoSync | null,
): number {
  let seconds = 0;
  if (echo > MIN_EFFECT_AMOUNT) {
    const { feedback } = mapEchoAmount(echo);
    const echoCount = Math.ceil(LAST_ECHO_DB / (20 * Math.log10(feedback)));
    // The first echo is one delay late, and the last one sounds for another.
    seconds += (echoCount + 1) * selectEchoDelaySeconds(echoSync);
  }
  if (space > MIN_EFFECT_AMOUNT) {
    seconds += SPACE_PRE_DELAY_SECONDS + SPACE_DECAY_SECONDS;
  }
  return seconds;
}
