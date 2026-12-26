/**
 * The library fades in what starts at time zero, for about 30 ms. Silence in
 * front takes the fade, and is cut off again (spec 011, "Measured").
 */
const LEAD_IN_SECONDS = 0.2;

/** The same sound, as long as before, `semitones` higher or lower. */
export default async function renderPitch(
  audioBuffer: AudioBuffer,
  semitones: number,
): Promise<AudioBuffer> {
  // Loaded on first use: most projects never shift a track.
  const { default: SignalsmithStretch } = await import('signalsmith-stretch');

  const { numberOfChannels, sampleRate } = audioBuffer;
  const leadIn = Math.round(LEAD_IN_SECONDS * sampleRate);
  const length = leadIn + audioBuffer.length;
  const context = new OfflineAudioContext(numberOfChannels, length, sampleRate);
  const stretch = await SignalsmithStretch(context, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [numberOfChannels],
  });
  await stretch.addBuffers(
    getChannels(audioBuffer).map((samples) => {
      const padded = new Float32Array(length);
      padded.set(samples, leadIn);
      return padded;
    }),
  );
  await stretch.schedule({
    active: true,
    input: 0,
    output: 0,
    rate: 1,
    semitones,
  });
  stretch.connect(context.destination);
  const rendered = await context.startRendering();

  const pitched = new AudioBuffer({
    numberOfChannels,
    length: audioBuffer.length,
    sampleRate,
  });
  getChannels(rendered).forEach((samples, channel) =>
    pitched.copyToChannel(samples.subarray(leadIn), channel),
  );
  return pitched;
}

function getChannels(audioBuffer: AudioBuffer): Float32Array<ArrayBuffer>[] {
  return Array.from({ length: audioBuffer.numberOfChannels }, (_, channel) =>
    audioBuffer.getChannelData(channel),
  );
}
