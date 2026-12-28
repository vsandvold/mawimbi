# Traps in `recording/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## `Tone.UserMedia.open()` hardcodes its `getUserMedia` constraints, with no override API

Low-latency mic capture needs echo cancellation/noise suppression/AGC off, mono, and `latency: 0` — none of which `Tone.UserMedia.open()` exposes a way to set. `MicrophoneService` instead calls `navigator.mediaDevices.getUserMedia()` directly with those constraints and injects the resulting stream into `UserMedia`'s private `_stream`/`_mediaStream` fields (#219). Fragile across Tone upgrades by construction — recheck this workaround on every Tone version bump.
