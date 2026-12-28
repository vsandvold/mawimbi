// Post-effect offline render — spec 004 M6 (#494). Rebuilds the track's
// Player → EffectsChain segment in a fresh offline context (Tone nodes
// can't cross contexts, kb/domain.md's context-registry gotcha) and renders
// it at the track's *original* duration — tails beyond that are still
// audible live but visually truncated (spec non-goal) — so the CQT
// pipeline can re-analyse what the post-effect audio actually sounds like.
//
// Builds the offline context manually (`new Tone.OfflineContext(...)` +
// explicit `context` on every node) instead of using `Tone.Offline()`.
// `Tone.Offline()` implements this by mutating the process-global "current
// context" (`Tone.setContext()`) for the duration of its callback, then
// restoring whatever was current *when that call started*
// (node_modules/tone/Tone/core/context/Offline.ts) — not a real stack. The
// live-effects-preview scheduler (effectsPreview.ts) fires a new offline
// render every ~150ms while a slider is dragged, and each render takes
// 1-5+ seconds (measured; see effectsPreview.ts's PREVIEW_THROTTLE_MS
// comment) — so overlapping Tone.Offline() calls are the norm for any drag
// longer than ~1s, not a rare edge case. Confirmed via a real-Tone.js repro
// (not the mocked test harness): when a later-started call's render
// finishes *after* an earlier one's, its restore overwrites the correct
// live context with the earlier call's already-rendered, defunct
// OfflineContext — permanently stranding the process-global context for
// the rest of the session. Everything that reads `Tone.getContext()`/
// `Tone.getDestination()`/`Tone.getTransport()` afterward (not just this
// module) then operates against a dead context instead of the real one.
// Building our own OfflineContext and threading it explicitly through
// every node sidesteps the global entirely — this code never reads or
// writes it.
import * as Tone from 'tone';
import {
  MIN_EFFECT_AMOUNT,
  SPACE_DECAY_SECONDS,
  mapCrushAmount,
  mapEchoAmount,
  mapSpaceAmount,
  mapToneAmount,
  type EffectAmounts,
} from './EffectsChain';
import {
  ECHO_MAX_DELAY_SECONDS,
  selectEchoDelaySeconds,
  type EchoSync,
} from './echoSync';

const OFFLINE_RENDER_CHANNELS = 2;
/** Of sound. Four minutes with a reverb take 11 s, so about 0.2 s of work. */
const ABORT_CHECK_SECONDS = 5;

/** Also builds the tracks of an exported mix (`renderMix`). */
export async function buildEffectsChain(
  amounts: EffectAmounts,
  context: Tone.OfflineContext,
  echoSync: EchoSync | null,
): Promise<Tone.ToneAudioNode[]> {
  const nodes: Tone.ToneAudioNode[] = [];

  // Same node as the live chain: Tone.BitCrusher is worklet-backed, and
  // worklets were confirmed to process correctly during offline rendering
  // on exactly this kind of freshly-built context (spec 007 M1,
  // kb/decisions.md 2026-07-24) — so the documented pure-math/Chebyshev
  // fallbacks aren't needed and there is only one crush implementation.
  if (amounts.crush > MIN_EFFECT_AMOUNT) {
    const { bits, wet } = mapCrushAmount(amounts.crush);
    // `wet` set on the param, not passed in — Tone types this constructor's
    // options from BitCrusher's worklet options, which omit the `wet` every
    // Effect subclass has (same as EffectsChain.ensureNode).
    const crusher = new Tone.BitCrusher({ bits, context });
    crusher.wet.value = wet;
    nodes.push(crusher);
  }
  if (amounts.tone > MIN_EFFECT_AMOUNT) {
    nodes.push(
      new Tone.Filter({
        frequency: mapToneAmount(amounts.tone).cutoffHz,
        type: 'lowpass',
        context,
      }),
    );
  }
  if (amounts.echo > MIN_EFFECT_AMOUNT) {
    const { wet, feedback } = mapEchoAmount(amounts.echo);
    nodes.push(
      // Same `selectEchoDelaySeconds` call the live chain makes, so this
      // render has the delay the user is actually hearing — one shared param source, not duplicated math (spec 007
      // Goal 5). `maxDelay` for the same reason as the live chain's.
      new Tone.FeedbackDelay({
        delayTime: selectEchoDelaySeconds(echoSync),
        maxDelay: ECHO_MAX_DELAY_SECONDS,
        feedback,
        wet,
        context,
      }),
    );
  }
  if (amounts.space > MIN_EFFECT_AMOUNT) {
    const reverb = new Tone.Reverb({
      decay: SPACE_DECAY_SECONDS,
      wet: mapSpaceAmount(amounts.space).wet,
      context,
    });
    // The impulse response generates asynchronously — skipping this
    // await silently omits the reverb's contribution instead of failing
    // (verified against real Tone 15.1.22, kb/verification.md, #489).
    await reverb.ready;
    nodes.push(reverb);
  }

  return nodes;
}

// Renders `audioBuffer` through the given effects chain on a fresh,
// self-contained offline context — never touches the process-global Tone
// context (see the module-level comment above for why that matters).
async function renderOnOfflineContext(
  audioBuffer: AudioBuffer,
  amounts: EffectAmounts,
  durationSeconds: number,
  startOffset: number,
  echoSync: EchoSync | null,
  signal?: AbortSignal,
): Promise<AudioBuffer> {
  // Not one that Tone makes, which cannot be suspended.
  const { sampleRate } = audioBuffer;
  const nativeContext = new OfflineAudioContext(
    OFFLINE_RENDER_CHANNELS,
    Math.ceil(durationSeconds * sampleRate),
    sampleRate,
  );
  const context = new Tone.OfflineContext(nativeContext);
  const buffer = new Tone.ToneAudioBuffer(audioBuffer);
  const player = new Tone.Player({ url: buffer, context });
  const nodes = await buildEffectsChain(amounts, context, echoSync);

  player.chain(...nodes, context.destination);
  player.start(0, startOffset);
  if (signal) {
    hurryWhenAborted(signal, nativeContext, () => {
      for (const node of [player, ...nodes]) node.dispose();
    });
  }

  signal?.throwIfAborted();
  // Not asynchronous, see `renderMix`.
  const rendered = await context.render(false);
  signal?.throwIfAborted();
  return rendered.get()!;
}

/**
 * A render cannot be stopped, and one that is left suspended keeps its memory
 * for good. Without its nodes, the rest is done in no time.
 */
function hurryWhenAborted(
  signal: AbortSignal,
  context: OfflineAudioContext,
  removeNodes: () => void,
): void {
  // Firefox cannot suspend. There it goes on to the end for nothing.
  if (typeof context.suspend !== 'function') return;
  const seconds = context.length / context.sampleRate;
  let isRemoved = false;
  for (
    let time = ABORT_CHECK_SECONDS;
    time < seconds;
    time += ABORT_CHECK_SECONDS
  ) {
    void context.suspend(time).then(() => {
      if (signal.aborted && !isRemoved) {
        isRemoved = true;
        removeNodes();
      }
      return context.resume();
    });
  }
}

/** Rejects soon after `signal` is aborted. */
export default async function renderTrackOffline(
  audioBuffer: AudioBuffer,
  amounts: EffectAmounts,
  echoSync: EchoSync | null = null,
  signal?: AbortSignal,
): Promise<AudioBuffer> {
  return renderOnOfflineContext(
    audioBuffer,
    amounts,
    audioBuffer.duration,
    0,
    echoSync,
    signal,
  );
}

// A capped window of the track's audio, rendered post-effect for the live
// effects preview (spec 006 M6, mawimbi#543) — sibling of the full-track
// `renderTrackOffline` above, sharing the same effects-chain construction.
// `plan.renderStartSeconds`/`renderDurationSeconds` include
// `plan.prerollSeconds` of lead-in so reverb/delay state is warmed by real
// preceding audio before the window that's actually shown; the preroll is
// trimmed from the rendered output before it's returned, so the caller
// (and the CQT analysis after it) only ever sees the output window.
export async function renderTrackOfflineWindow(
  audioBuffer: AudioBuffer,
  amounts: EffectAmounts,
  plan: {
    renderStartSeconds: number;
    renderDurationSeconds: number;
    prerollSeconds: number;
  },
  echoSync: EchoSync | null = null,
): Promise<AudioBuffer> {
  const rendered = await renderOnOfflineContext(
    audioBuffer,
    amounts,
    plan.renderDurationSeconds,
    plan.renderStartSeconds,
    echoSync,
  );

  return trimAudioBufferStart(rendered, plan.prerollSeconds);
}

function trimAudioBufferStart(
  buffer: AudioBuffer,
  trimSeconds: number,
): AudioBuffer {
  if (trimSeconds <= 0) return buffer;

  const trimSamples = Math.min(
    buffer.length,
    Math.round(trimSeconds * buffer.sampleRate),
  );
  const length = buffer.length - trimSamples;
  const trimmed = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length,
    sampleRate: buffer.sampleRate,
  });

  const channelData = new Float32Array(length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    buffer.copyFromChannel(channelData, channel, trimSamples);
    trimmed.copyToChannel(channelData, channel);
  }
  return trimmed;
}
