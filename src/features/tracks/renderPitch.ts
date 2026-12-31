import { type PitchShift } from './pitch';
import { type StretchRequest, type StretchResponse } from './pitch.worker';

/**
 * The library fades in what starts at time zero, for about 30 ms. Silence in
 * front takes the fade, and is cut off again (spec 011, "Measured").
 */
const LEAD_IN_SECONDS = 0.2;

/**
 * How much of a piece is never stretched. All of it at half the speed, an
 * attack that took 2 ms took 60 ms, and a plucked string sounded blown.
 */
const ATTACK_SECONDS = 0.06;

/** All in samples, but for the shift. */
export type PieceToRender = PitchShift & {
  offset: number;
  length: number;
  /** How long it gets. */
  outputLength: number;
  /** Rendered on top, of what comes after it. */
  tail: number;
};

/** The same sound, as long as before, higher or lower. */
export default function renderPitch(
  audioBuffer: AudioBuffer,
  shift: PitchShift,
): Promise<AudioBuffer> {
  const { length } = audioBuffer;
  return renderPiece(audioBuffer, {
    offset: 0,
    ...shift,
    length,
    outputLength: length,
    tail: 0,
  });
}

/** A piece of a recording at another pitch or length. */
export async function renderPiece(
  audioBuffer: AudioBuffer,
  { offset, length, semitones, isVoice, outputLength, tail }: PieceToRender,
): Promise<AudioBuffer> {
  const { numberOfChannels, sampleRate } = audioBuffer;
  const leadIn = Math.round(LEAD_IN_SECONDS * sampleRate);
  const channels = getChannels(audioBuffer).map((samples) => {
    const padded = new Float32Array(leadIn + length + tail);
    padded.set(samples.subarray(offset, offset + length + tail), leadIn);
    return padded;
  });

  const change = { active: true, semitones, isVoice } as const;
  // Begun in the past, because a change removes those that are not older.
  const changes = [{ ...change, input: -1, output: -1, rate: 1 }];
  if (outputLength !== length) {
    const attack = Math.min(
      ATTACK_SECONDS * sampleRate,
      length / 2,
      outputLength / 2,
    );
    const attackEnd = (leadIn + attack) / sampleRate;
    const rate = (length - attack) / (outputLength - attack);
    changes.push({ ...change, input: attackEnd, output: attackEnd, rate });
  }

  const pieceLength = outputLength + tail;
  const rendered = await stretch({
    channels,
    sampleRate,
    outputLength: leadIn + pieceLength,
    changes,
  });
  const piece = new AudioBuffer({
    numberOfChannels,
    length: pieceLength,
    sampleRate,
  });
  rendered.forEach((samples, channel) =>
    piece.copyToChannel(
      samples.subarray(leadIn, leadIn + pieceLength),
      channel,
    ),
  );
  return piece;
}

type Pending = {
  resolve: (channels: Float32Array<ArrayBuffer>[]) => void;
  reject: (error: Error) => void;
};

let worker: Worker | null = null;
let lastId = 0;
const pending = new Map<number, Pending>();

function stretch(
  request: Omit<StretchRequest, 'id'>,
): Promise<Float32Array<ArrayBuffer>[]> {
  // Started on first use: most projects never shift anything.
  worker ??= startWorker();
  const id = ++lastId;
  const message: StretchRequest = { ...request, id };
  worker.postMessage(
    message,
    request.channels.map(({ buffer }) => buffer),
  );
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

function startWorker(): Worker {
  const started = new Worker(new URL('./pitch.worker.ts', import.meta.url), {
    type: 'module',
  });
  // It could not be loaded, or broke down. The next render tries anew.
  const fail = (message: string) => {
    started.terminate();
    worker = null;
    for (const { reject } of pending.values()) reject(new Error(message));
    pending.clear();
  };
  started.onmessage = ({ data }: MessageEvent<StretchResponse>) => {
    if ('error' in data) {
      fail(data.error);
      return;
    }
    pending.get(data.id)?.resolve(data.channels);
    pending.delete(data.id);
  };
  started.onerror = ({ message }) => fail(message);
  return started;
}

function getChannels(audioBuffer: AudioBuffer): Float32Array<ArrayBuffer>[] {
  return Array.from({ length: audioBuffer.numberOfChannels }, (_, channel) =>
    audioBuffer.getChannelData(channel),
  );
}
