import * as Tone from 'tone';
import { TRACK_CHANNEL_COUNT } from '../tracks/channelVolume';
import { type EffectAmounts } from '../tracks/EffectsChain';
import { type EchoSync } from '../tracks/echoSync';
import { buildEffectsChain } from '../tracks/renderTrackOffline';
import { getMaxTailSeconds, TAIL_END_DB } from './mixTail';

const MIX_CHANNEL_COUNT = 2;
const FULL_SCALE = 1;

export type MixTrack = {
  audioBuffer: AudioBuffer;
  startTime: number;
  volumeDb: number;
  effects: EffectAmounts;
  echoSync: EchoSync | null;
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
  sampleRate: number,
): Promise<Mix> {
  const endSeconds = Math.max(...tracks.map(getEndSeconds));
  const maxSeconds = Math.max(
    ...tracks.map(
      (track) =>
        getEndSeconds(track) + getMaxTailSeconds(track.effects, track.echoSync),
    ),
  );
  // Never the global context, see renderTrackOffline.
  const context = new Tone.OfflineContext(
    MIX_CHANNEL_COUNT,
    maxSeconds,
    sampleRate,
  );
  await Promise.all(tracks.map((track) => addTrack(track, context)));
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

function getEndSeconds({ audioBuffer, startTime }: MixTrack): number {
  return startTime + audioBuffer.duration;
}

async function addTrack(
  { audioBuffer, startTime, volumeDb, effects, echoSync }: MixTrack,
  context: Tone.OfflineContext,
): Promise<void> {
  const player = new Tone.Player({
    url: new Tone.ToneAudioBuffer(audioBuffer),
    context,
  });
  // What a Tone.Channel consists of, but for solo. Tone keeps every context
  // that a solo was made in, and with it the memory of each export.
  const channel = new Tone.PanVol({
    volume: volumeDb,
    channelCount: TRACK_CHANNEL_COUNT,
    context,
  });
  const nodes = await buildEffectsChain(effects, context, echoSync);
  player.chain(...nodes, channel, context.destination);
  player.start(startTime);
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
