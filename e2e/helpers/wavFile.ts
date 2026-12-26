/**
 * Reads WAV files in the test itself. A browser would accept a file with a
 * wrong header, and would resample it.
 */
import { readFileSync } from 'fs';
import type { Page } from '@playwright/test';

export type WavFile = {
  sampleRate: number;
  bitsPerSample: number;
  /** One per side, -1 to 1. */
  channels: Float32Array[];
};

const CHUNK_HEADER_BYTES = 8;
const RIFF_HEADER_BYTES = 12;
const PCM_FORMAT = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;
const INT16_SCALE = 32768;

/** Runs `action`, waits for the file that it downloads, and reads it. */
export async function catchWavDownload(
  page: Page,
  action: () => Promise<unknown>,
): Promise<{ fileName: string; wav: WavFile }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    action(),
  ]);
  return {
    fileName: download.suggestedFilename(),
    wav: readWavFile(await download.path()),
  };
}

export function readWavFile(filePath: string): WavFile {
  return decodeWav(readFileSync(filePath));
}

/** Throws when anything but 16-bit PCM, or a size, is off. */
export function decodeWav(file: Buffer): WavFile {
  const isWav =
    file.toString('latin1', 0, 4) === 'RIFF' &&
    file.toString('latin1', 8, 12) === 'WAVE';
  if (!isWav) throw new Error('not a WAV file');
  if (file.readUInt32LE(4) !== file.length - CHUNK_HEADER_BYTES) {
    throw new Error('the WAV header states a wrong file size');
  }

  const chunks = readChunks(file);
  const format = chunks.get('fmt ');
  const data = chunks.get('data');
  if (!format || !data) throw new Error('the WAV file misses a part');

  const numChannels = format.readUInt16LE(2);
  const sampleRate = format.readUInt32LE(4);
  const byteRate = format.readUInt32LE(8);
  const frameBytes = format.readUInt16LE(12);
  const bitsPerSample = format.readUInt16LE(14);
  if (
    format.readUInt16LE(0) !== PCM_FORMAT ||
    bitsPerSample !== BITS_PER_SAMPLE
  ) {
    throw new Error('not 16-bit PCM');
  }
  if (
    frameBytes !== numChannels * BYTES_PER_SAMPLE ||
    byteRate !== sampleRate * frameBytes ||
    data.length % frameBytes !== 0
  ) {
    throw new Error('the WAV header contradicts itself');
  }

  const numFrames = data.length / frameBytes;
  const channels = Array.from({ length: numChannels }, (_, channel) =>
    Float32Array.from(
      { length: numFrames },
      (_, i) =>
        data.readInt16LE(i * frameBytes + channel * BYTES_PER_SAMPLE) /
        INT16_SCALE,
    ),
  );
  return { sampleRate, bitsPerSample, channels };
}

function readChunks(file: Buffer): Map<string, Buffer> {
  const chunks = new Map<string, Buffer>();
  let offset = RIFF_HEADER_BYTES;
  while (offset + CHUNK_HEADER_BYTES <= file.length) {
    const name = file.toString('latin1', offset, offset + 4);
    const size = file.readUInt32LE(offset + 4);
    const start = offset + CHUNK_HEADER_BYTES;
    if (start + size > file.length) {
      throw new Error(`the WAV part "${name}" is cut off`);
    }
    chunks.set(name, file.subarray(start, start + size));
    // Parts start at even positions.
    offset = start + size + (size % 2);
  }
  return chunks;
}
