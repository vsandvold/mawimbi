// EffectsChain — per-track insert effects between TrackPlayer and Tone.Channel.
//
// Four one-knob macros in fixed order: Crush (bit-depth reduction) → Tone
// (lowpass filter) → Echo (feedback delay) → Space (reverb), each a 0–100
// amount. Space comes after the channel, because all tracks share its reverb
// (`SharedSpace`). The others are here.
//
// Amount 0 means the node is fully disconnected — bypass, not wet=0 — so idle
// tracks pay no DSP cost (#167, spec 004 Decision 3). Nodes are created lazily
// on first activation and kept (disconnected) across bypass so re-activation
// is instant.

import * as Tone from 'tone';
import { getShiftName, ORIGINAL_PITCH } from './pitch';
import {
  ECHO_MAX_DELAY_SECONDS,
  selectEchoDelaySeconds,
  type EchoSync,
} from './echoSync';

// The conventional signal-chain order: distortion, then tone shaping, then
// the time-based effects with reverb last. Crush stays first (spec 007
// Decision 5 — distortion before space); Tone now sits between it and the
// time-based pair, so the lowpass tames the harmonics Crush adds *before*
// Echo and Space repeat them, rather than filtering an already-reverberant
// signal. This ordering is also what the drawer lists, since the sliders are
// rendered straight off this constant.
export const EFFECT_ORDER = ['crush', 'tone', 'echo', 'space'] as const;
export type EffectId = (typeof EFFECT_ORDER)[number];
export type EffectAmounts = Record<EffectId, number>;

/** Those that every track has for itself. */
export type InsertEffectId = Exclude<EffectId, 'space'>;
const INSERT_ORDER = EFFECT_ORDER.filter(
  (effectId): effectId is InsertEffectId => effectId !== 'space',
);

export const MIN_EFFECT_AMOUNT = 0;
export const MAX_EFFECT_AMOUNT = 100;

export const DEFAULT_EFFECT_AMOUNTS: EffectAmounts = {
  crush: MIN_EFFECT_AMOUNT,
  space: MIN_EFFECT_AMOUNT,
  echo: MIN_EFFECT_AMOUNT,
  tone: MIN_EFFECT_AMOUNT,
};

// Field separator of `hashEffectAmounts`' output.
const HASH_SEPARATOR = ':';

// Separator between the effect names inside the chain field, and the
// brackets that make that field recognizable as one — a macro amount is a
// plain number, so it can never be mistaken for a bracketed list (and an
// all-bypass chain's empty list is still `[]`, not an empty field).
const CHAIN_SEPARATOR = '>';
const CHAIN_FIELD_OPEN = '[';
const CHAIN_FIELD_CLOSE = ']';
const PITCH_FIELD_PREFIX = 'pitch';

// Layout of the hash's amount fields — append-only, and deliberately *not*
// `EFFECT_ORDER`. A reorder must change the chain field and nothing else:
// permuting the amount fields as well would also invalidate every
// single-effect render, which no reorder can audibly change. A new macro
// appends here and takes its own place in `EFFECT_ORDER`, independently.
const HASH_FIELD_ORDER: EffectId[] = ['crush', 'space', 'echo', 'tone'];

// Decimal places the echo's delay time contributes to the hash. Three is
// millisecond resolution — finer than any visible difference, and
// enough that two subdivisions can never round together.
const ECHO_DELAY_HASH_DIGITS = 3;

// Stable string key for a set of amounts, not a cryptographic hash — spec
// 004 M6 stores this alongside a track's persisted analysis to detect
// whether a re-render is needed against the *current* effect settings.
//
// `echoSync` contributes the resolved delay time rather than the
// subdivision name, because the delay is what the render actually used: the
// same subdivision against a re-estimated tempo is a different sound, and
// the persisted analysis has to read as stale for it (spec 007 M4, #560).
//
// Shape: `[chain]:crush:space:echo:tone:delay` — the leading chain field
// (see `hashChainField`) makes the *order* part of the key, so reordering
// `EFFECT_ORDER` invalidates the renders it changes and only those, without
// touching anything here. The amount fields follow `HASH_FIELD_ORDER`,
// which a reorder deliberately does not move. A shifted track has one more
// field at the end, `pitch3`, or `pitch3voice` for a voice. Others have none, so that their stored analyses
// stay valid.
export function hashEffectAmounts(
  amounts: EffectAmounts,
  echoSync: EchoSync | null = null,
  pitchSemitones = ORIGINAL_PITCH,
  isVoice = false,
): string {
  return [
    hashChainField(amounts),
    ...HASH_FIELD_ORDER.map((effectId) => amounts[effectId]),
    hashEchoDelayField(amounts, echoSync),
    ...(pitchSemitones === ORIGINAL_PITCH
      ? []
      : [
          `${PITCH_FIELD_PREFIX}${getShiftName({ semitones: pitchSemitones, isVoice })}`,
        ]),
  ].join(HASH_SEPARATOR);
}

// The effects the render actually passed through, in chain order. Order is
// part of what a render *sounds* like — a filter into a reverb is not a
// reverb into a filter — so amounts alone can't answer "is this analysis
// still current?": two renders with the same amounts under different orders
// would hash alike whenever the reordered amounts happen to be equal.
//
// Only the *active* effects are listed, because amount 0 disconnects the
// node entirely (bypass, not wet=0): a dry or single-effect render sounds
// identical whatever the order around it is, and listing the bypassed ones
// would re-analyse every track in every existing project for a change none
// of them can hear.
function hashChainField(amounts: EffectAmounts): string {
  const active = EFFECT_ORDER.filter(
    (effectId) => amounts[effectId] > MIN_EFFECT_AMOUNT,
  );
  return `${CHAIN_FIELD_OPEN}${active.join(CHAIN_SEPARATOR)}${CHAIN_FIELD_CLOSE}`;
}

// A bypassed echo is disconnected from the chain entirely (amount 0 means
// bypass, not wet=0), so its delay time cannot change what the render
// sounds like. Hashing it regardless would mark every track stale the
// moment its tempo estimate lands, re-rendering and re-analysing for no
// visible difference.
function hashEchoDelayField(
  amounts: EffectAmounts,
  echoSync: EchoSync | null,
): string {
  const audible = amounts.echo > MIN_EFFECT_AMOUNT ? echoSync : null;
  return selectEchoDelaySeconds(audible).toFixed(ECHO_DELAY_HASH_DIGITS);
}

// Macro curves (spec 004 open question 2). Amount maps to wet/feedback/
// cutoff only; the character parameters (decay, delay time) are fixed:
// Tone.Reverb regenerates its impulse response asynchronously on every
// decay change (silent until ready, #489) and delay-time ramps pitch-warp
// the echoes — neither survives a live slider drag. Values are first-pass
// defaults; ear-tuning on device is flagged for the spec's human-QA pass.
// Exported so renderTrackOffline (spec 004 M6, #494) can rebuild the same
// character parameters when re-rendering a track post-effect offline.

// Crush's character parameter is its bit depth, which the macro *does*
// drive (unlike reverb decay or delay time): it is the timbre this macro
// exists to change, and Tone.BitCrusher's `bits` is a plain Param that
// ramps without artefacts. 16 bits is transparent (the node's own maximum,
// audibly a no-op) and ~3 is the coarse, obviously-digital end — below
// that the signal is mostly quantization noise rather than a crushed
// version of the source.
const CRUSH_MAX_BITS = 16;
const CRUSH_MIN_BITS = 3;
// Deliberately below 1, unlike a "fully wet at maximum" macro would be:
// Tone.BitCrusher's worklet is connected inside `ToneAudioWorklet`'s async
// `addAudioWorkletModule(...).then(...)` (its `onReady`), so between
// constructing the node and that promise resolving the *wet* path passes no
// signal at all. At wet 1.0 the crossfade has also attenuated the dry path
// to nothing, so the track goes briefly, audibly silent the first time
// Crush is activated in a session — the same "silent until ready" hazard as
// Tone.Reverb's asynchronous impulse response (#489), reached by a
// different mechanism. Keeping a dry floor means the worst case is a short
// dip, not a dropout (Space's 0.8 has the same effect for the same class of
// reason). /code-review on PR #578.
const CRUSH_MAX_WET = 0.8;
export const SPACE_DECAY_SECONDS = 4;
const SPACE_MAX_WET = 0.8;
const ECHO_MAX_WET = 0.5;
const ECHO_MIN_FEEDBACK = 0.1;
const ECHO_MAX_FEEDBACK = 0.6;
const TONE_MAX_CUTOFF_HZ = 12000;
const TONE_MIN_CUTOFF_HZ = 200;

// Short ramp to avoid zipper noise on live slider changes.
export const PARAM_RAMP_SECONDS = 0.05;

type EffectNodes = {
  crush?: Tone.BitCrusher;
  echo?: Tone.FeedbackDelay;
  tone?: Tone.Filter;
};

// Common surface of Tone.Signal/Tone.Param the macros drive.
type RampableParam = {
  value: number;
  rampTo: (value: number, rampTime: number) => unknown;
};

class EffectsChain {
  private source: Tone.ToneAudioNode;
  private destination: Tone.ToneAudioNode;
  private amounts: Record<InsertEffectId, number> = {
    crush: MIN_EFFECT_AMOUNT,
    tone: MIN_EFFECT_AMOUNT,
    echo: MIN_EFFECT_AMOUNT,
  };
  private echoSync: EchoSync | null = null;
  private nodes: EffectNodes = {};
  private isResting = false;

  constructor(source: Tone.ToneAudioNode, destination: Tone.ToneAudioNode) {
    this.source = source;
    this.destination = destination;
    this.rewire();
  }

  setAmount(effectId: InsertEffectId, amount: number): void {
    const clamped = clampAmount(amount);
    const wasActive = this.isActive(effectId);
    this.amounts[effectId] = clamped;
    if (this.isResting) return;

    if (clamped > MIN_EFFECT_AMOUNT) {
      this.ensureNode(effectId);
      // A node reconnecting from bypass still holds its pre-bypass params;
      // ramping from those would replay the old intensity for the ramp
      // duration. Snap on (re)activation — the node was silent, so there
      // is no zipper risk — and ramp only on live changes.
      if (wasActive) {
        this.rampAmount(effectId, clamped);
      } else {
        this.snapAmount(effectId, clamped);
      }
    }
    if (wasActive !== this.isActive(effectId)) {
      this.rewire();
    }
  }

  getAmount(effectId: InsertEffectId): number {
    return this.amounts[effectId];
  }

  // Tempo-synced Echo (spec 007 Goal 5, #560). The delay time is **snapped**,
  // never ramped: ramping it sweeps the delay line and pitch-warps the
  // echoes on the way, which is why spec 004 fixed it as a constant (#492).
  // A subdivision commit is a discrete, explicit user action rather than a
  // continuous drag, so the momentary discontinuity is licensed — the same
  // license as the snap on reactivation above (spec 007 Decision 5: character
  // params are fixed *during* interaction; discrete commits may snap them).
  //
  // No node is created here: a track can carry a sync while its Echo sits at
  // 0, and `ensureNode` picks the current sync up when the macro is first
  // turned on.
  setEchoSync(echoSync: EchoSync | null): void {
    const previous = selectEchoDelaySeconds(this.echoSync);
    this.echoSync = echoSync;
    const delaySeconds = selectEchoDelaySeconds(echoSync);
    if (delaySeconds === previous) return;
    if (this.nodes.echo) {
      this.nodes.echo.delayTime.value = delaySeconds;
    }
  }

  getEchoSync(): EchoSync | null {
    return this.echoSync;
  }

  /**
   * For a track that nobody hears. Nodes that are only disconnected would play
   * the echoes from before when it is heard again, so they go.
   */
  rest(): void {
    this.isResting = true;
    this.source.disconnect();
    this.dispose();
  }

  wake(): void {
    this.isResting = false;
    for (const effectId of INSERT_ORDER) {
      if (!this.isActive(effectId)) continue;
      this.ensureNode(effectId);
      this.snapAmount(effectId, this.amounts[effectId]);
    }
    this.rewire();
  }

  dispose(): void {
    for (const node of this.createdNodes()) {
      node.dispose();
    }
    this.nodes = {};
  }

  private isActive(effectId: InsertEffectId): boolean {
    return this.amounts[effectId] > MIN_EFFECT_AMOUNT;
  }

  private rewire(): void {
    this.source.disconnect();
    for (const node of this.createdNodes()) {
      node.disconnect();
    }
    const activeNodes = INSERT_ORDER.filter((effectId) =>
      this.isActive(effectId),
    ).map((effectId) => this.nodes[effectId]!);
    this.source.chain(...activeNodes, this.destination);
  }

  private ensureNode(effectId: InsertEffectId): void {
    if (this.nodes[effectId]) return;
    // `context: this.source.context` is required, not cosmetic: without it
    // a bare `new Tone.Filter(...)` binds to whatever Tone.getContext()
    // (the process-global current context) happens to be at this exact
    // moment, rather than to the live track's own context. renderTrackOffline
    // used to swap that global out from under live code this way (fixed in
    // #554 — it now builds its own Tone.OfflineContext and never touches the
    // global at all), and any future code that does the same thing — a
    // library call, a worker bridge, anything reaching for Tone.setContext()
    // — would silently re-break this the same way: a live-chain node bound
    // to the wrong context makes rewire()'s subsequent source.chain(...)
    // throw (native "cannot connect to an AudioNode belonging to a
    // different audio context"), and since source.disconnect() already ran,
    // the track is left silently disconnected from the destination bus for
    // the rest of the session — confirmed via a real-Tone.js repro, not
    // speculative (session notes, not yet in kb/).
    const context = this.source.context;
    switch (effectId) {
      case 'crush':
        // Worklet-backed, and confirmed to render correctly on the manual
        // Tone.OfflineContext renderTrackOffline builds (spec 007 M1,
        // kb/decisions.md 2026-07-24) — so the same node serves the live
        // chain and the offline renders, with no second implementation.
        // `wet` is set on the param rather than passed in: Tone types
        // BitCrusher's constructor options from its *worklet* options, which
        // omit the `wet` every Effect subclass actually has. Silent until
        // `snapAmount` runs (still before `rewire` wires it up).
        this.nodes.crush = new Tone.BitCrusher({
          bits: CRUSH_MAX_BITS,
          context,
        });
        this.nodes.crush.wet.value = 0;
        break;
      case 'echo':
        // `maxDelay` is required, not cosmetic: it fixes the size of the
        // underlying native delay line at construction and cannot be raised
        // afterwards, and Tone's own default is 1s — a quarter note below
        // 60 BPM exceeds that, and the native DelayNode *clamps* rather than
        // erroring, so a slow track's synced echo would silently play at the
        // wrong time (spec 007 M4, #560).
        this.nodes.echo = new Tone.FeedbackDelay({
          delayTime: selectEchoDelaySeconds(this.echoSync),
          maxDelay: ECHO_MAX_DELAY_SECONDS,
          feedback: ECHO_MIN_FEEDBACK,
          wet: 0,
          context,
        });
        break;
      case 'tone':
        this.nodes.tone = new Tone.Filter({
          frequency: TONE_MAX_CUTOFF_HZ,
          type: 'lowpass',
          context,
        });
        break;
    }
  }

  private rampAmount(effectId: InsertEffectId, amount: number): void {
    for (const [param, target] of this.paramTargets(effectId, amount)) {
      param.rampTo(target, PARAM_RAMP_SECONDS);
    }
  }

  private snapAmount(effectId: InsertEffectId, amount: number): void {
    for (const [param, target] of this.paramTargets(effectId, amount)) {
      param.value = target;
    }
  }

  private paramTargets(
    effectId: InsertEffectId,
    amount: number,
  ): Array<[RampableParam, number]> {
    switch (effectId) {
      case 'crush': {
        const { bits, wet } = mapCrushAmount(amount);
        return [
          [this.nodes.crush!.bits, bits],
          [this.nodes.crush!.wet, wet],
        ];
      }
      case 'echo': {
        const { wet, feedback } = mapEchoAmount(amount);
        return [
          [this.nodes.echo!.wet, wet],
          [this.nodes.echo!.feedback, feedback],
        ];
      }
      case 'tone': {
        // Filter's frequency Signal is typed in Frequency units (string |
        // number); the macro only ever writes plain Hz numbers.
        const frequency = this.nodes.tone!
          .frequency as unknown as RampableParam;
        return [[frequency, mapToneAmount(amount).cutoffHz]];
      }
    }
  }

  private createdNodes(): Tone.ToneAudioNode[] {
    return INSERT_ORDER.flatMap((effectId) => this.nodes[effectId] ?? []);
  }
}

export function mapCrushAmount(amount: number): {
  bits: number;
  wet: number;
} {
  // Exponential, so equal slider steps feel like equal steps of coarseness:
  // the audible difference between 16 and 12 bits is far smaller than
  // between 6 and 4, and a linear sweep would spend most of its travel in
  // the inaudible upper range.
  const bitRatio = CRUSH_MIN_BITS / CRUSH_MAX_BITS;
  const t = normalize(amount);
  return {
    bits: CRUSH_MAX_BITS * Math.pow(bitRatio, t),
    wet: t * CRUSH_MAX_WET,
  };
}

export function mapSpaceAmount(amount: number): { wet: number } {
  return { wet: normalize(amount) * SPACE_MAX_WET };
}

/** Equal power, as Tone mixes an effect with the sound that goes into it. */
export function getMixLevels(wet: number): { dry: number; wet: number } {
  const angle = (wet * Math.PI) / 2;
  return { dry: Math.cos(angle), wet: Math.sin(angle) };
}

export function mapEchoAmount(amount: number): {
  wet: number;
  feedback: number;
} {
  const t = normalize(amount);
  return {
    wet: t * ECHO_MAX_WET,
    feedback: ECHO_MIN_FEEDBACK + t * (ECHO_MAX_FEEDBACK - ECHO_MIN_FEEDBACK),
  };
}

export function mapToneAmount(amount: number): { cutoffHz: number } {
  // Exponential sweep so equal slider steps feel like equal pitch steps;
  // more amount = lower cutoff = darker.
  const octaveRatio = TONE_MIN_CUTOFF_HZ / TONE_MAX_CUTOFF_HZ;
  return {
    cutoffHz: TONE_MAX_CUTOFF_HZ * Math.pow(octaveRatio, normalize(amount)),
  };
}

export function clampAmount(amount: number): number {
  return Math.min(MAX_EFFECT_AMOUNT, Math.max(MIN_EFFECT_AMOUNT, amount));
}

function normalize(amount: number): number {
  return clampAmount(amount) / MAX_EFFECT_AMOUNT;
}

export default EffectsChain;
