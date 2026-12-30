import * as Tone from 'tone';
import { TRACK_CHANNEL_COUNT } from '../tracks/channelVolume';
import { type Clip, getClipEnd } from '../tracks/clips';
import { EDGE_FADE_SECONDS } from '../tracks/clipSegments';
import { type CurvePoint, type TrackCurvePoints } from '../tracks/curves';
import LevelPlayback from '../tracks/LevelPlayback';
import { type EffectAmounts, MIN_EFFECT_AMOUNT } from '../tracks/EffectsChain';
import { type EchoSync } from '../tracks/echoSync';
import { buildEffectsChain } from '../tracks/renderTrackOffline';
import {
  playClips,
  SCHEDULE_INTERVAL_SECONDS,
  type ClipPlayback,
  type ClipSound,
} from '../tracks/playClips';
import PartSends from '../tracks/PartSends';
import SharedSpace, { SpaceSend } from '../tracks/SharedSpace';
import { getClipTailSeconds, getMaxTailSeconds, TAIL_END_DB } from './mixTail';

const MIX_CHANNEL_COUNT = 2;
const FULL_SCALE = 1;

export type MixTrack = {
  sound: ClipSound;
  /** At least one. */
  clips: Clip[];
  volumeDb: number;
  /** Its fades. */
  curves: TrackCurvePoints;
  effects: EffectAmounts;
  echoSync: EchoSync | null;
};

/** What is told little by little of what is to come. */
type Scheduled = Pick<ClipPlayback, 'schedule'> & {
  readonly isScheduled: boolean;
};

export type Mix = {
  /** One per side, from -1 to 1. */
  channels: Float32Array[];
  sampleRate: number;
  /** By how much the mix was turned down to fit, 0 if it did. */
  reductionDb: number;
};

/** Renders what these tracks sound like together, from the start to the end. */
export default async function renderMix(
  tracks: MixTrack[],
  mixEffects: EffectAmounts,
  mixCurve: readonly CurvePoint[],
  sampleRate: number,
): Promise<Mix> {
  const endSeconds = Math.max(...tracks.map(getEndSeconds));
  const maxTrackSeconds = Math.max(
    ...tracks.map(
      (track) =>
        getMaxEndSeconds(track) +
        EDGE_FADE_SECONDS +
        getMaxTailSeconds(track.effects, track.echoSync),
    ),
  );
  const maxSeconds = maxTrackSeconds + getMaxTailSeconds(mixEffects, null);
  // Never the global context, see renderTrackOffline.
  // Not one that Tone makes, which cannot be suspended.
  const nativeContext = new OfflineAudioContext(
    MIX_CHANNEL_COUNT,
    Math.ceil(maxSeconds * sampleRate),
    sampleRate,
  );
  const context = new Tone.OfflineContext(nativeContext);
  const mixLevel = new Tone.Gain({ context }).connect(context.destination);
  const mixInput = await addMixEffects(mixEffects, mixLevel);
  const space = new SharedSpace(mixInput);
  const playbacks = await Promise.all(
    tracks.map((track) => addTrack(track, context, mixInput, space)),
  );
  await space.ready;
  const mixFades = addCurve(mixCurve, [mixLevel]);
  scheduleWhileRendering([...playbacks.flat(), ...mixFades], nativeContext);
  // Not asynchronous: that waits for a timer once per second of sound, and a
  // browser lets the timers of a page in the background wait for a second.
  const rendered = (await context.render(false)).get()!;

  const channels = Array.from({ length: MIX_CHANNEL_COUNT }, (_, channel) =>
    rendered.getChannelData(channel),
  );
  const minLength = Math.ceil(endSeconds * sampleRate);
  return { ...finishMix(channels, minLength), sampleRate };
}

/** Cuts off what is silent after `minLength`, and turns down what is too loud. */
export function finishMix(
  channels: Float32Array[],
  minLength: number,
): Pick<Mix, 'channels' | 'reductionDb'> {
  const peak = Math.max(...channels.map(getPeak));
  const tailEndLevel = peak * 10 ** (TAIL_END_DB / 20);
  const length = Math.max(
    minLength,
    ...channels.map((samples) => findEnd(samples, tailEndLevel)),
  );
  const gain = peak > FULL_SCALE ? FULL_SCALE / peak : 1;
  return {
    channels: channels.map((samples) => {
      const kept = samples.subarray(0, length);
      return gain === 1 ? kept : kept.map((sample) => sample * gain);
    }),
    reductionDb: Math.max(0, 20 * Math.log10(peak / FULL_SCALE)),
  };
}

function getEndSeconds({ sound, clips }: MixTrack): number {
  return Math.max(...clips.map((clip) => getHeardEnd(clip, sound)));
}

/** With the echoes and the reverb of its clips. */
function getMaxEndSeconds({ sound, clips, echoSync }: MixTrack): number {
  const ends = clips.map(
    (clip) => getHeardEnd(clip, sound) + getClipTailSeconds(clip, echoSync),
  );
  return Math.max(...ends);
}

function getHeardEnd(clip: Clip, { recording }: ClipSound): number {
  const length = Math.min(clip.length, recording.duration - clip.offset);
  return getClipEnd({ ...clip, length });
}

/**
 * As in playback, clips are started little by little. All at once, a track
 * with 1,000 of them took 20 times as long.
 */
function scheduleWhileRendering(
  playbacks: Scheduled[],
  context: OfflineAudioContext,
): void {
  const waiting = playbacks.filter((playback) => !playback.isScheduled);
  if (waiting.length === 0) return;
  // Firefox cannot suspend: slower there, but the same.
  if (typeof context.suspend !== 'function') {
    for (const playback of waiting) playback.schedule(0, Infinity);
    return;
  }
  const seconds = context.length / context.sampleRate;
  for (
    let time = SCHEDULE_INTERVAL_SECONDS;
    time < seconds;
    time += SCHEDULE_INTERVAL_SECONDS
  ) {
    void context.suspend(time).then(() => {
      for (const playback of waiting) playback.schedule(time);
      return context.resume();
    });
  }
}

/** What `MixBus` does live. Resolves to where the tracks play into. */
async function addMixEffects(
  effects: EffectAmounts,
  destination: Tone.ToneAudioNode,
): Promise<Tone.ToneAudioNode> {
  const context = destination.context as Tone.OfflineContext;
  const input = new Tone.Gain({ context });
  const output = new Tone.Gain({ context });
  input.chain(...(await buildInserts(effects, context, null)), output);
  const space = new SharedSpace(destination);
  new SpaceSend(output, space, destination, effects.space);
  await space.ready;
  return input;
}

async function addTrack(
  { sound, clips, volumeDb, curves, effects, echoSync }: MixTrack,
  context: Tone.OfflineContext,
  mixInput: Tone.ToneAudioNode,
  space: SharedSpace,
): Promise<Scheduled[]> {
  const output = new Tone.Gain({ context });
  // What a Tone.Channel consists of, but for solo. Tone keeps every context
  // that a solo was made in, and with it the memory of each export.
  const makeFader = () =>
    new Tone.PanVol({
      volume: volumeDb,
      channelCount: TRACK_CHANNEL_COUNT,
      context,
    });
  const channel = makeFader();
  const nodes = await buildInserts(effects, context, echoSync);
  const partGain = new Tone.Gain({ context }).connect(output);
  const level = new Tone.Gain({ context });
  output.chain(...nodes, channel, level);
  new SpaceSend(level, space, mixInput, effects.space);
  const spaceWay = {
    first: new Tone.Gain({ context }),
    last: new Tone.Gain({ context }),
  };
  spaceWay.first.chain(makeFader(), spaceWay.last);
  const partSends = new PartSends(output, spaceWay, space);
  partSends.setEchoSync(echoSync);
  partSends.prepare(clips);
  return [
    playClips(context, sound, clips, partGain, 0, 0, partSends),
    ...addCurve(curves.volume, [level, spaceWay.last]),
    ...addCurve(curves.partVolume, [partGain, ...partSends.inputs]),
  ];
}

function addCurve(
  points: readonly CurvePoint[],
  gains: Tone.Gain[],
): Scheduled[] {
  if (points.length === 0) return [];
  const params = gains.map(({ input }) => input.gain);
  return [new LevelPlayback(params, points, 0, 0)];
}

/** All but Space, which is a send. */
function buildInserts(
  effects: EffectAmounts,
  context: Tone.OfflineContext,
  echoSync: EchoSync | null,
): Promise<Tone.ToneAudioNode[]> {
  const inserts = { ...effects, space: MIN_EFFECT_AMOUNT };
  return buildEffectsChain(inserts, context, echoSync);
}

function getPeak(samples: Float32Array): number {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}

/** The length up to and including the last sample that is louder. */
function findEnd(samples: Float32Array, level: number): number {
  let length = samples.length;
  while (length > 0 && Math.abs(samples[length - 1]) <= level) length--;
  return length;
}
