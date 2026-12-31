// Whisper, by way of @huggingface/transformers. Its ready-made pipeline cannot
// find the language (it takes English), nor say whether anybody sings, nor
// where a line ends, so this asks the model itself.

import type { TranscriptionSegment } from './types';
import { toLines, type Chunk } from './toLines';

const MODEL_ID = 'onnx-community/whisper-base_timestamped';
export const WHISPER_SAMPLE_RATE = 16_000;
const SAMPLES_PER_FRAME = 160;
/** What a time in Whisper's answer is counted in. */
const TIME_STEP_S = 0.02;

/** As Whisper's makers have it. Only a loop needs more for 30 s of singing. */
const MAX_TOKENS = 224;
/** For a second try, when the same words came again and again. */
const REPETITION_PENALTY = 1.2;

/** Whisper says "Thank you" or "you" where nobody sings, but it has doubts. */
const MAX_DOUBT = 0.3;
const MAX_MADE_UP_WORDS = 3;

// The library has no types for what is used here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Library = any;

export type DownloadProgress = {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
};

export type Whisper = {
  /** How likely each language is, such as `en`. */
  hearLanguage: (samples: Float32Array) => Promise<Map<string, number>>;
  /** Lines in seconds from the start of the samples, at most 30 s of them. */
  hearLines: (
    samples: Float32Array,
    language: string,
  ) => Promise<TranscriptionSegment[]>;
};

export async function loadWhisper(
  onProgress: (progress: DownloadProgress) => void,
): Promise<Whisper> {
  const { pipeline, env, Tensor } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  const { model, processor, tokenizer }: Library = await pipeline(
    'automatic-speech-recognition',
    MODEL_ID,
    { dtype: 'q8', device: 'wasm', progress_callback: onProgress },
  );
  const { decoder_start_token_id, lang_to_id, no_timestamps_token_id } =
    model.generation_config;
  const noSpeechId = no_timestamps_token_id - 1;
  const firstTimeId = no_timestamps_token_id + 1;

  /** Encoding takes longest, so it is done once for all questions. */
  async function encode(samples: Float32Array): Promise<Library> {
    const { input_features } = await processor(samples);
    const { encoder_outputs } =
      await model._prepare_encoder_decoder_kwargs_for_generation({
        inputs_tensor: input_features,
        model_inputs: { input_features },
        model_input_name: 'input_features',
        generation_config: { guidance_scale: null },
      });
    return { inputs: input_features, encoder_outputs };
  }

  /** The first token says the language, and whether there is speech at all. */
  async function getFirstTokenChances({ encoder_outputs }: Library) {
    const startToken = [BigInt(decoder_start_token_id)];
    const { logits } = await model({
      encoder_outputs,
      decoder_input_ids: new Tensor('int64', startToken, [1, 1]),
    });
    return softmax(logits.data);
  }

  async function generate(encoded: Library, options: Library) {
    const { sequences, token_timestamps } = await model.generate({
      ...encoded,
      ...options,
      max_new_tokens: MAX_TOKENS,
      return_timestamps: true,
      return_token_timestamps: true,
    });
    const tokens: bigint[] = sequences.tolist()[0];
    const times: number[] = token_timestamps.tolist()[0];
    const first = tokens.findIndex((token) => Number(token) >= firstTimeId);
    const start = Math.max(0, first);
    return { tokens: tokens.slice(start), times: times.slice(start) };
  }

  function decode(
    { tokens, times }: { tokens: bigint[]; times: number[] },
    seconds: number,
    return_timestamps: true | 'word',
  ): Chunk[] {
    const part = {
      stride: [seconds, 0, 0],
      is_last: true,
      tokens,
      token_timestamps: times,
    };
    const options = {
      time_precision: TIME_STEP_S,
      return_timestamps,
      force_full_sequences: false,
    };
    return tokenizer._decode_asr([part], options)[1].chunks;
  }

  return {
    hearLanguage: async (samples) => {
      const chances = await getFirstTokenChances(await encode(samples));
      const ids = Object.entries<number>(lang_to_id);
      return new Map(
        ids.map(([token, id]) => [token.slice(2, -2), chances[id]]),
      );
    },
    hearLines: async (samples, language) => {
      const encoded = await encode(samples);
      const chances = await getFirstTokenChances(encoded);
      const options = {
        language,
        num_frames: Math.floor(samples.length / SAMPLES_PER_FRAME),
      };
      let answer = await generate(encoded, options);
      if (answer.tokens.length >= MAX_TOKENS) {
        answer = await generate(encoded, {
          ...options,
          repetition_penalty: REPETITION_PENALTY,
        });
      }
      const seconds = samples.length / WHISPER_SAMPLE_RATE;
      const words = decode(answer, seconds, 'word');
      const isMadeUp =
        chances[noSpeechId] > MAX_DOUBT && words.length <= MAX_MADE_UP_WORDS;
      if (isMadeUp) return [];
      const texts = decode(answer, seconds, true).map(({ text }) => text);
      return toLines(texts, words);
    },
  };
}

function softmax(logits: Float32Array): Float32Array {
  const highest = logits.reduce((a, b) => Math.max(a, b), -Infinity);
  const chances = logits.map((logit) => Math.exp(logit - highest));
  const sum = chances.reduce((a, b) => a + b, 0);
  return chances.map((chance) => chance / sum);
}
