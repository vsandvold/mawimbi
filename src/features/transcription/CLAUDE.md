# Traps in `transcription/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Basic Pitch fails at certain lengths unless silence is added

TensorFlow.js joins the model's windows 16 at a time, and a group of one gives a shader that does not compile. One in 16 lengths above 26 s therefore gave no notes at all, with only an error in the console (#677). `avoidSingleWindow` in `MelodyExtractor.ts` adds silence there. Give sound to the model through `extractMelody` only, and check a new version of the library at 574,785 samples of 22,050 Hz.

## Whisper hears 30 seconds, takes everything for English, and makes words up

- The library cuts off what is longer than 30 s, with only a warning. So `findSungParts` cuts the recording into parts first, and leaves out silence.
- Without a language, the library takes English (`language: null` does not detect one). `hearLanguage` asks the model.
- Where nobody sings, it says "Thank you" or "you", but gives a high chance of no speech at the same time. `hearLines` drops these.
- It can repeat one word until its tokens run out, which takes six times as long. `hearLines` then asks once more, with a penalty for repetition.

`whisper.ts` calls functions of `@huggingface/transformers` that are not public (`_decode_asr`, `_prepare_encoder_decoder_kwargs_for_generation`). No test runs the real model. After a new version of the library, or a change in `whisper.ts`, `toLines.ts` or `findSungParts.ts`: `npm run build`, then `node scripts/check-lyrics.mjs <recording of a voice>`.

## Lyrics that were stored are kept until `TRANSCRIPTION_VERSION` changes

A better way to find them reaches a project only when the version in `ProjectStorageService` goes up.
