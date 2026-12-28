# Traps in `export/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Never make a `Tone.Channel` in an offline context

Its solo registers in a static map by context, and disposing it leaves the context there, with the memory of the whole render. `renderMix` uses `Tone.PanVol`, which is a channel without solo. It must otherwise build a track as `MixerService` does: what changes the sound there belongs in both.
