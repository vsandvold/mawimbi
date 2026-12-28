// SharedSpace — the one reverb that all tracks share, live and in the export.
//
// A reverb costs more than all other effects of a track together: eight of
// them took 55 % of a processor core, and one that eight tracks share took 9 %
// (measured in Chromium). Space is the last effect of a track, and what follows
// it only changes the level, so sharing one sounds the same.

import * as Tone from 'tone';
import {
  mapSpaceAmount,
  MIN_EFFECT_AMOUNT,
  PARAM_RAMP_SECONDS,
  SPACE_DECAY_SECONDS,
} from './EffectsChain';

const ONLY_REVERB = 1;

class SharedSpace {
  private reverb: Tone.Reverb | null = null;

  constructor(private readonly destination: Tone.ToneAudioNode) {}

  /** Made when the first track needs it. */
  get input(): Tone.ToneAudioNode {
    this.reverb ??= new Tone.Reverb({
      decay: SPACE_DECAY_SECONDS,
      wet: ONLY_REVERB,
      // Never the global one, see `EffectsChain.ensureNode`.
      context: this.destination.context,
    }).connect(this.destination);
    return this.reverb;
  }

  /** The reverb is silent until then. */
  get ready(): Promise<void> {
    return this.reverb?.ready ?? Promise.resolve();
  }
}

/**
 * Brings a track to the output, and as much of it as its amount says to the
 * reverb. It comes after volume, mute and solo, so these count for both.
 */
export class SpaceSend {
  private readonly dry: Tone.Gain;
  private readonly wet: Tone.Gain;
  constructor(
    source: Tone.ToneAudioNode,
    private readonly space: SharedSpace,
    destination: Tone.ToneAudioNode,
    private amount = MIN_EFFECT_AMOUNT,
  ) {
    const { context } = destination;
    const { dry, wet } = getSpaceLevels(amount);
    this.dry = new Tone.Gain({ context, gain: dry });
    this.wet = new Tone.Gain({ context, gain: wet });
    source.connect(this.dry);
    source.connect(this.wet);
    this.dry.connect(destination);
    if (amount > MIN_EFFECT_AMOUNT) this.wet.connect(this.space.input);
  }

  getAmount(): number {
    return this.amount;
  }

  setAmount(amount: number): void {
    const wasActive = this.amount > MIN_EFFECT_AMOUNT;
    const isActive = amount > MIN_EFFECT_AMOUNT;
    this.amount = amount;

    const { dry, wet } = getSpaceLevels(amount);
    this.dry.gain.rampTo(dry, PARAM_RAMP_SECONDS);
    if (wasActive && isActive) {
      this.wet.gain.rampTo(wet, PARAM_RAMP_SECONDS);
    } else if (isActive) {
      this.wet.gain.value = wet;
      this.wet.connect(this.space.input);
    } else if (wasActive) {
      // With no track connected, the browser stops working on the reverb.
      this.wet.disconnect();
    }
  }

  dispose(): void {
    this.dry.dispose();
    this.wet.dispose();
  }
}

/** Equal power, as Tone mixes an effect with the sound that goes into it. */
export function getSpaceLevels(amount: number): { dry: number; wet: number } {
  const angle = (mapSpaceAmount(amount).wet * Math.PI) / 2;
  return { dry: Math.cos(angle), wet: Math.sin(angle) };
}

export default SharedSpace;
