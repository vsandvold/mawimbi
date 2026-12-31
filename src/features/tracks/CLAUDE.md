# Traps in `tracks/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Volume slider uses dB conversion

Channel volume (slider 0–100) is converted to decibels by `sliderToDb` (`tracks/sliderDb.ts`): `20 * Math.log((value + 1) / 101)` — not in components. `getChannelVolumeDb` (`channelVolume.ts`) adds the normalization and stereo gain for `MixerService`. `MicrophoneService`'s monitor volume slider (spec 005) reuses the same formula, then `Tone.dbToGain()` to get the linear value `Tone.Gain`'s `gain` param expects (unlike a channel's volume, which is already a dB-unit param).

## A disconnected Web Audio subgraph stops rendering entirely — its params and any buffered audio freeze mid-value

Bypass-via-disconnect (the pattern spec 004's per-track effect chains use) means a node reconnecting from bypass still holds whatever wet/feedback values it had when it was disconnected, plus up to a delay line's worth of stale buffered audio. `EffectsChain` therefore _snaps_ (never ramps) params on (re)activation — the node was silent going in, so there's no zipper-noise risk — which also instantly attenuates any stale delay-line replay down to the new amount (#492). Ramp only for changes made while the node is already live and connected.

## `Tone.BitCrusher`'s constructor options type omits `wet`, though the node has one

Its two overloads are `(bits?: number)` and `(options?: Partial<BitCrusherWorkletOptions>)` — and `BitCrusherWorkletOptions` descends from `ToneAudioWorkletOptions`, _not_ from `EffectOptions`, so `wet` is missing from the type even though `BitCrusher extends Effect` and the runtime constructor accepts it (`Effect`'s constructor reads `options.wet`). Passing `{ bits, wet, context }` is a `tsc` error, not a runtime one. Set it on the param instead — `crusher.wet.value = wet` — rather than casting the options object; both `EffectsChain.ensureNode` and `renderTrackOffline`'s `buildEffectsChain` do this (#558). Worth checking the declared option type before assuming any worklet-backed Tone effect takes the full `Effect` option set.

## Check whether a new effect connects asynchronously before mapping its wet to 1.0

`Tone.BitCrusher` passes no sound on its wet path until its worklet module has loaded, while the dry path is already turned down. At wet 1.0 the first activation in a session silences the track for a moment, which is why `CRUSH_MAX_WET` is 0.8 (`EffectsChain.ts`, PR #578).

## Do not render with an audio worklet that brings WebAssembly

Chromium never gives back the memory of an offline context with one, not even after a garbage collection. After about 125 of them, `startRendering` no longer answered, so 125 taps on a pitch button ended all of it until a reload (#671). `pitch.worker.ts` therefore runs the processor of signalsmith-stretch in an ordinary worker, once for all renders, by standing in for the worklet's globals. It relies on how the library is built, so check it after an update (`e2e/track-pitch.spec.ts`, `scripts/check-pitch-build.mjs`).

`schedule` of that library drops every change that is not older than the current time, which is 0 there. `renderPiece` therefore begins its first change at -1. With 0, the second one replaces it without a word, and the sound comes out early.

## The pitch library remembers the settings of the last render

`schedule` starts from the change before it, also when that was for another sound. After one voice, everything was rendered as a voice. `toSchedule` in `pitch.worker.ts` therefore gives every setting each time, and a new one belongs there as well.

Its formant compensation also makes a voice softer, by 3 dB an octave up, so the worker brings it back to the level that it had. What is done to a voice depends on `TrackSound.isVoice`, which can change long after the track was made: the instrument is found later, or the user corrects it.

## Never start all sources of a track at once

Chromium goes through every source that is still to come for each 3 ms of sound. 2,000 of them let the sound fall to less than half speed, and an export of 1,000 took 20 times as long. `ClipPlayback.schedule` therefore starts only the next 4 seconds. Live, `TrackPlayer` calls it once a second on Tone's timer. In the export, the context is suspended once per second. That is why `renderMix` hands Tone a native `OfflineAudioContext`: Tone's own has no `suspend`.

## What is scheduled too late begins late, but keeps its length

A source with a start in the past begins as soon as it can, from its given offset. So the first clip came some milliseconds late and the later ones did not, which put them out of phase (measured). It happened because Tone tells of a start only when its timer runs next, after the page has drawn the press of play. So start the transport only with `startTransport`, which tells of it at once. If `TrackPlayer` is late all the same, it joins in where the transport is by then, so tracks and takes stay in step.

## What pauses must stay connected for a moment

A browser stops working on nodes that nothing plays into. A change of volume that was under way then stays where it was, for good: a track was 2 dB too loud after a pause right after the first play. `TrackPlayer` plays silence along until a second after it stops.

The end of that silence had the same trap. Tone schedules a change 0.05 s ahead, and one that was made just before the silence ended never took effect: a track that was heard again two seconds after it was silenced stayed mute. So every setter of `AudioChannel` calls `TrackPlayer.awaitChange`, which puts the end off. A change that is made after the end is not lost (measured in Chromium).

## Set a gain's `value` as well, not only its first event

`setValueAtTime(0, begin)` can take effect one sample after a source that starts at `begin`. Until then the gain is 1, so one sample came through at full level: a click, and only where the sound is not at zero there. `ClipPlayback.setLevels` sets both.

## A track has two sounds: the original and what is heard

`retrieveAudioBuffer` returns the original, which melody, rhythm, instrument, lyrics, gain and the fader are made from. `getPitchState(trackId).sound` is what plays now, and is `null` while a track that was loaded shifted is rendered. What shows the sound has to use the second.

Parts with their own pitch, length, Crush or Tone are on top of that: `TrackPieces` renders each, and `retrieveSound(trackId)` gives the recording and these pieces, which is what plays and is exported. An edit is only heard once its pieces are ready. Until then `getPiecesState(trackId).clips` are the ones from before, and `whenSoundReady` waits for them. A change that makes one of the two wait for the other has to be in one `batch`, or an export in between gets the old notes.

## A rendered piece that nobody finds is silent

`toSegments` joins clips that run on, and asks for the piece of the joined clip by its key. `TrackPieces` has to render the same joined clips (`joinForPlaying`), not those of the track, or the part is silent without a word. What changes the sound of a piece belongs in `getPieceKey`.

`isReshaped` is a pitch or length of its own, `isRendered` also Crush or Tone. Only reshaped clips stay apart when they are joined, because each begins with its own attack.

## `Tone.FeedbackDelay`'s `maxDelay` defaults to 1 second, and the native `DelayNode` clamps rather than errors

`maxDelay` sizes the underlying delay line at construction and cannot be raised afterwards; a `delayTime` beyond it is silently clamped, so the echo plays at the wrong time with nothing reporting a problem. This became reachable with tempo-synced Echo (#560): a quarter note below 60 BPM exceeds 1 s, and essentia estimates down to 40 BPM (1.5 s). Every `FeedbackDelay` in this app is constructed with an explicit `maxDelay: ECHO_MAX_DELAY_SECONDS` (`echoSync.ts`, 2 s — a quarter note at 30 BPM); `selectEchoDelaySeconds` clamps to the same constant, so the two can't drift apart.

## `restoreTrack` fires the same `onTrackCreated` hook `createTrack` does — anything hooked there re-runs on every page load

`TrackService.createTrack` and `restoreTrack` both end with `this.onTrackCreated?.(trackId, audioBuffer)`, and `AudioService` hooks instrument classification to it. A restored track therefore re-ran the full essentia + ONNX pass on every reload to recompute a label already sitting on its track record, because the service's cache is in-memory only (there is no `classifications` store). The fix shape is a persisted-result short-circuit _seeded before_ the restore, not a check inside the hook: `useRestoreAudio` calls `classificationService.hydrate(trackId, track.instrument)` before `restoreTrack`, and `classify()`'s existing `done` check does the rest (mawimbi#584). Any future per-track background job hooked to `onTrackCreated` needs the same treatment — the hook alone cannot tell a first upload from a reload, and nothing about the call site hints that it runs twice in a track's life.

## A track with Space on a clip has two faders

The reverb of a clip leaves the track before its effects, so it does not pass the track's channel. `PartSends` therefore has a second one, and whatever changes volume, mute, solo or gain has to change both: in `AudioChannel` live, and in `renderMix`. `playClips` asks `PartSends` for its nodes when it starts a clip, so `prepare(clips)` has to be called before new clips play, or they sound without their effects.

## What a fade has to reach

A track has two curves (spec 015). `volume` comes after the effects: on the channel, and on the second fader of `PartSends`. `partVolume` comes before them: on the dry sound, on the echo of the parts, and on what they send to Space. A new way for sound to leave a track has to pass both, or it goes on at full level in a fade. The mix has one, last in `MixBus`. Live, `LevelCurve` moves these levels, and `renderMix` schedules the same with `LevelPlayback`. Nothing else may write to them: volume, mute and solo have nodes of their own.

## Chromium forgets a change of level that ended while its node was idle

A node without sound is not worked out. A ramp that begins and ends in that time is dropped, and the level stays where it was before, so a track that came back after a pause was at the wrong level. `LevelPlayback` therefore always has one event in the future. For the same reason it does not trust an event at the very beginning, and sets the value as well.

## A tone in a reverb is as loud as chance has it

The reverb is made from noise, new in each audio context. Two exports of one tone with Space differed by 6 dB at the same moment. Measure Space with noise (`kind: 'burst'`), where they agree within 0.3 dB, and do not compare such exports sample by sample.
