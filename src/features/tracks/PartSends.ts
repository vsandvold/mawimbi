// PartSends — the echo and the reverb of single clips (spec 014, decision 6).
//
// A clip says how much of it goes into each, so both sound on after it, and its
// neighbours stay as they are. All clips of a track share one echo. It plays
// into the track, whose own effects then shape it as well. For the reverb,
// there is the one that all tracks share.

import * as Tone from 'tone';
import { type Clip, type SendEffectId } from './clips';
import {
  ECHO_MAX_DELAY_SECONDS,
  type EchoSync,
  selectEchoDelaySeconds,
} from './echoSync';
import { type ClipSends } from './playClips';
import type SharedSpace from './SharedSpace';

/** What the reverb of the clips goes through, from first to last. */
export type SpaceWay = {
  first: Tone.Gain;
  last: Tone.ToneAudioNode;
};

/**
 * The same for all clips, because they share the echo. The amount of each only
 * says how loud its echoes are, not how many there are.
 */
export const PART_ECHO_FEEDBACK = 0.45;
const ONLY_ECHO = 1;

class PartSends implements ClipSends {
  /** What clips play into. A fade of a part turns it down, not the echo. */
  private readonly echoInput: Tone.Gain;
  private echoNode: Tone.FeedbackDelay | null = null;
  private isSpaceUsed = false;
  private clips: readonly Clip[] = [];
  private echoSync: EchoSync | null = null;
  private isResting = false;

  /**
   * `spaceWay` has the volume, mute and solo of the track and its fades, so
   * that these count for the reverb of its clips, as for that of the track.
   */
  constructor(
    private readonly output: Tone.ToneAudioNode,
    private readonly spaceWay: SpaceWay,
    private readonly sharedSpace: SharedSpace,
  ) {
    this.echoInput = new Tone.Gain({ context: output.context });
  }

  /** Which have to follow the fades of parts, as the track itself. */
  get inputs(): Tone.Gain[] {
    return [this.echoInput, this.spaceWay.first];
  }

  get echo(): Tone.ToneAudioNode | null {
    return this.echoNode && this.echoInput;
  }

  get space(): Tone.ToneAudioNode | null {
    return this.isSpaceUsed ? this.spaceWay.first : null;
  }

  /** To be called before these clips play. Makes only what they need. */
  prepare(clips: readonly Clip[]): void {
    this.clips = clips;
    this.update();
  }

  /** Snapped, never ramped, see `EffectsChain.setEchoSync`. */
  setEchoSync(echoSync: EchoSync | null): void {
    this.echoSync = echoSync;
    const delaySeconds = selectEchoDelaySeconds(echoSync);
    if (this.echoNode && this.echoNode.delayTime.value !== delaySeconds) {
      this.echoNode.delayTime.value = delaySeconds;
    }
  }

  /** An echo goes on without input, and would sound when it is heard again. */
  rest(): void {
    this.isResting = true;
    this.update();
  }

  wake(): void {
    this.isResting = false;
    this.update();
  }

  dispose(): void {
    this.rest();
    this.echoInput.dispose();
    this.spaceWay.first.dispose();
    this.spaceWay.last.dispose();
  }

  private update(): void {
    const isUsed = (effectId: SendEffectId) =>
      !this.isResting && this.clips.some((clip) => clip[effectId]);

    if (isUsed('echo')) {
      this.echoNode ??= this.createEcho();
    } else if (this.echoNode) {
      this.echoInput.disconnect();
      this.echoNode.dispose();
      this.echoNode = null;
    }

    const isSpaceUsed = isUsed('space');
    if (isSpaceUsed === this.isSpaceUsed) return;
    this.isSpaceUsed = isSpaceUsed;
    if (isSpaceUsed) this.spaceWay.last.connect(this.sharedSpace.input);
    else this.spaceWay.last.disconnect();
  }

  private createEcho(): Tone.FeedbackDelay {
    const echo = new Tone.FeedbackDelay({
      delayTime: selectEchoDelaySeconds(this.echoSync),
      // Fixed for good, and more is cut off silently, see `EffectsChain`.
      maxDelay: ECHO_MAX_DELAY_SECONDS,
      feedback: PART_ECHO_FEEDBACK,
      wet: ONLY_ECHO,
      // Never the global one, see `EffectsChain.ensureNode`.
      context: this.output.context,
    }).connect(this.output);
    this.echoInput.connect(echo);
    return echo;
  }
}

export default PartSends;
