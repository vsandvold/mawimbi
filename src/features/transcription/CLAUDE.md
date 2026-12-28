# Traps in `transcription/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Basic Pitch fails at certain lengths unless silence is added

TensorFlow.js joins the model's windows 16 at a time, and a group of one gives a shader that does not compile. One in 16 lengths above 26 s therefore gave no notes at all, with only an error in the console (#677). `avoidSingleWindow` in `MelodyExtractor.ts` adds silence there. Give sound to the model through `extractMelody` only, and check a new version of the library at 574,785 samples of 22,050 Hz.
