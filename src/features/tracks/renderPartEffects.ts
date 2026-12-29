// Crush and Tone of a part, worked into its sound (spec 014, decision 6). Made
// of the same nodes as those of a whole track, so that both sound alike.

import * as Tone from 'tone';
import { DEFAULT_EFFECT_AMOUNTS, type EffectAmounts } from './EffectsChain';
import { buildEffectsChain } from './renderTrackOffline';

/**
 * What comes before a part goes through the filter as well, so that it sounds
 * as if it had been on all along. At its lowest, 0.02 s are enough.
 */
const LEAD_IN_SECONDS = 0.05;

/** In samples. It may go on beyond the end of the sound, in silence. */
type Part = { offset: number; length: number };

export default async function renderPartEffects(
  audioBuffer: AudioBuffer,
  { offset, length }: Part,
  amounts: Pick<EffectAmounts, 'crush' | 'tone'>,
): Promise<AudioBuffer> {
  const { numberOfChannels, sampleRate } = audioBuffer;
  const leadIn = Math.min(offset, Math.round(LEAD_IN_SECONDS * sampleRate));
  const input = copyPart(audioBuffer, {
    offset: offset - leadIn,
    length: leadIn + length,
  });

  // Never the global context, see `renderTrackOffline`.
  const context = new Tone.OfflineContext(
    new OfflineAudioContext(numberOfChannels, input.length, sampleRate),
  );
  const nodes = await buildEffectsChain(
    { ...DEFAULT_EFFECT_AMOUNTS, ...amounts },
    context,
    null,
  );
  const source = context.createBufferSource();
  source.buffer = input;
  Tone.connectSeries(source, ...nodes, context.destination);
  source.start();
  // Not asynchronous, see `renderMix`.
  const rendered = (await context.render(false)).get()!;
  for (const node of nodes) node.dispose();
  return copyPart(rendered, { offset: leadIn, length });
}

function copyPart(
  audioBuffer: AudioBuffer,
  { offset, length }: Part,
): AudioBuffer {
  const { numberOfChannels, sampleRate } = audioBuffer;
  const part = new AudioBuffer({ numberOfChannels, length, sampleRate });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = audioBuffer.getChannelData(channel);
    part.copyToChannel(samples.subarray(offset, offset + length), channel);
  }
  return part;
}
