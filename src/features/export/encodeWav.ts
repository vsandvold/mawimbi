const HEADER_BYTES = 44;
/** What the size in the header leaves out: "RIFF" and the size itself. */
const RIFF_PREFIX_BYTES = 8;
const FORMAT_CHUNK_BYTES = 16;
const PCM_FORMAT = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;
const MAX_INT16 = 32767;

/** A 16-bit WAV file. Samples beyond -1 and 1 are clipped. */
export default function encodeWav(
  channels: Float32Array[],
  sampleRate: number,
): ArrayBuffer {
  const frameCount = channels[0].length;
  const frameBytes = channels.length * BYTES_PER_SAMPLE;
  const dataBytes = frameCount * frameBytes;
  const file = new ArrayBuffer(HEADER_BYTES + dataBytes);

  const view = new DataView(file);
  writeText(view, 0, 'RIFF');
  view.setUint32(4, file.byteLength - RIFF_PREFIX_BYTES, true);
  writeText(view, 8, 'WAVEfmt ');
  view.setUint32(16, FORMAT_CHUNK_BYTES, true);
  view.setUint16(20, PCM_FORMAT, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * frameBytes, true);
  view.setUint16(32, frameBytes, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);
  writeText(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  // Little-endian like the file, on every device that runs a browser.
  const samples = new Int16Array(file, HEADER_BYTES);
  channels.forEach((channel, side) => {
    for (let i = 0; i < frameCount; i++) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      samples[i * channels.length + side] = Math.round(sample * MAX_INT16);
    }
  });
  return file;
}

function writeText(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
