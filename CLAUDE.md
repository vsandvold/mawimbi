# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Mawimbi is a web-based music creation and audio editing application built with React and TypeScript. Users upload or record audio, see each track as a glowing ribbon (String mode: custom CQT analysis + WebGL2), and manipulate them with playback, recording, mixing, and drag-and-drop reordering. Projects persist to IndexedDB. ML features classify the instrument on each track, transcribe melodies, and transcribe lyrics. Deployed on Netlify at https://mawimbi.netlify.app/.

## Commands

```bash
npm start                # Dev server at http://localhost:5173
npm run build            # Production build (tsc -b + vite build)
npm run lint             # ESLint (flat config, eslint.config.js)
npm test                 # Vitest in watch mode
npm run coverage         # Tests with coverage report
npm run test:e2e         # Playwright e2e tests (e2e/)
npm run test:e2e:update  # Playwright with --update-snapshots
npm run eval:agent       # Mix agent against its 65 test requests (evals/agent/README.md)
npm run eval:notes       # Found notes against notes that people wrote down (evals/notes/README.md)
```

To run a single test file:
```bash
npm test -- src/features/playback/__tests__/PlaybackService.test.ts
```

The main branch is `master`. Prettier + ESLint run on staged files via Husky pre-commit (lint-staged).

### GitHub CLI

The git remote uses a local proxy URL, so `gh` cannot infer the repo from the remote. Always pass `--repo vsandvold/mawimbi` explicitly:

```bash
gh issue view 19 --repo vsandvold/mawimbi
gh pr create --repo vsandvold/mawimbi ...
```

## Agent Harness

This repo has a harness for autonomous agent work: a knowledge base, a spec pipeline, and audit skills. The loop:

```
idea ──/spec──▶ specs/NNN-*.md ──/spec-to-issues──▶ GH issues ──/work-issue──▶ PRs
         │                                                            │
         └────────────── /kb read (ground) … /kb write (pay back) ────┘
                              /harness-audit keeps it all true
```

Session defaults: **ground nontrivial work with `/kb read` before planning, and capture durable learnings with `/kb write` before finishing.** When a request will clearly span multiple PRs, propose or create a spec first rather than waiting to be asked. The KB holds what/why (product, domain, rationale, verification know-how); CLAUDE.md stays the operating manual — the canonical boundary statement is in `kb/INDEX.md`. Specs pair every requirement with a verification an agent can run (or an explicit human-QA flag), and new verification infrastructure is built before the feature code that needs it; the spec lifecycle is defined in `specs/README.md`. `/council` deliberation is part of `/spec` planning and of architecturally significant decisions — for ordinary ambiguity, the Working Defaults' state-your-assumption rule below applies, not a council. `bash scripts/check-harness.sh` validates harness structure. `/maintenance` is the same idea for the app itself (`health`, `dependencies`, `code`); both also run on a schedule.

## Working Defaults

- `/code-review` is gated to explicit human invocation and cannot be triggered by the agent. Don't block PR creation on it: commit and open the PR first, then wait for a human to run `/code-review`; address confirmed findings in a separate commit once they do.
- Before reporting work as complete, verify it: run `npm run lint` and the tests relevant to the change. Only claim what you have evidence for from this session.
- Do the simplest thing that works. No features, refactors, or abstractions beyond what the task requires.
- When a decision is ambiguous, state the assumption you're making and proceed with a recommendation rather than presenting a menu of options.
- Prefer `git stash push -- <file>` over manual backup copies (`cp file file.bak`) when temporarily reverting a file to verify behavior (e.g. confirming a regression test fails without a fix). It's atomic and exact; ad-hoc copies can silently diverge from a linter or dev-server rewrite happening in between.

## Tech Stack

- **React 19** with TypeScript 6, built with **Vite 8** (path alias `@` → `src/`)
- **Tone.js 15** for audio engine (playback, transport, channels)
- **@preact/signals-react** for service-layer state
- **Tailwind CSS 4** + **shadcn/ui** components (Radix primitives) in `src/shared/ui/`; dark theme default via `ThemeProvider` (`shared/hooks/useTheme.tsx`); toasts via **sonner** (wrapped by `shared/message.ts`)
- **React Router 7** (library mode)
- **@dnd-kit** for drag-and-drop track reordering in the Mixer
- **ML**: `onnxruntime-web` + `essentia.js` (instrument classification), `@spotify/basic-pitch` (melody transcription), `@huggingface/transformers` Whisper (`onnx-community/whisper-base_timestamped`, lyrics transcription) — inference in Web Workers
- **idb** for IndexedDB persistence
- **Vitest** + React Testing Library (unit), **Playwright** (e2e)
- **Node 26 LTS** (see `.nvmrc`), **npm** as package manager

### Stubbed Node-only dependencies

`package.json` `overrides` replaces two transitive dependencies of `@huggingface/transformers` with an in-repo empty package (`stubs/empty-package`):

- `onnxruntime-node` (208MB of native binaries) — Node-runtime ONNX backend
- `sharp` (33MB with its `@img/*` binaries) — Node-runtime image processing

This app runs all inference in browser Web Workers via `onnxruntime-web` and never touches either package, so stubbing them cuts ~270MB (≈20%) from every install — which also speeds up the remote environment's `node_modules` reclaim recovery (see below).

**Gotcha if a future feature needs them** (running transformers under Node — scripts, SSR, real-inference tests outside the browser — or using sharp): the stub makes imports *resolve successfully to an empty module*, so failures show up as `X is not a function` / `undefined` backend errors at runtime, **not** as a missing-module error at install or build time. If you hit that, delete the corresponding line(s) from `overrides` in `package.json` and run `npm install`. The `file:` overrides are version-independent, so upgrading `@huggingface/transformers` does not require touching them.

## Architecture

The codebase uses a **package-by-feature** structure under `src/features/`. Each feature directory co-locates its service, bridge hook, signals, components, and tests (`__tests__/`). Cross-cutting utilities live in `src/shared/` (hooks, ui, layout, bottomSheet, dropzone, fullscreen, log, message, encodeWav, saveFile), which know nothing of any feature. `src/App.tsx` + `src/index.tsx` are the routing shell and bootstrap.

Within each feature, the same layered pattern applies:

```
UI Components & Effects    Read signals for rendering, call service functions for commands,
      │                    coordinate workflows (count-in, recording lifecycle)
      │
  Bridge Hooks             Call useSignals(), translate service signals into React props
      │
  Services & Signals       State machines that own signals and encapsulate audio engine
```

### Features

| Feature | What it owns |
|---------|-------------|
| `audio/` | AudioService (singleton bootstrap), AudioStartup, useAudioService context, dropouts + SoundStatsLine (sound that came too late, and memory of the tracks, in the log overlay) |
| `playback/` | PlaybackService (state machine), usePlaybackService |
| `recording/` | RecordingService, useRecordingService, MicrophoneService, WorkletRecorder, RecordingProcessor, LatencyCompensation |
| `storage/` | ProjectStorageService: all reading and writing of IndexedDB |
| `tracks/` | TrackService, useTrackService, MixerService, clips (what a track plays of its recording), clipSegments + playClips (how it sounds, live and exported), TrackPlayer (plays clips on the transport, exchanges them and the sound while they play), TrackPitch (pitch of a track), TrackPieces (notes at a pitch or length of their own) and renderPitch (renders both), EffectsChain, SharedSpace (the one reverb of all tracks), echoSync, renderTrackOffline, focusSignals, LoudnessNormalizer, Track types, eventUnit and boundaries (the user's corrections of the notes, stored with the track) |
| `analysis/` | What is measured in a track's sound: CQTAnalyser, percepts, AnalysisWorkerClient + worker (percepts, melody, rhythm), TrackAnalysisCache, useTrackAnalysis (restore or analyse, per track), AnalysisProcessor + magnitudeSource (live worklet), usePreviewOverlay + effectsPreview (effect preview), perceptualFeatures (what is measured, and what the picture and the notes are made from) |
| `timeline/` | Moving through the song: useTimelineScroll, scrubGesture, useTrackSwipe, PhantomScroller, ZoomControls, zoomSignals + useZoom, useTimelineZoom (pinch and wheel), timelineTrackTier |
| `stringmode/` | String mode, the timeline's view (spec 010): StringTimeline, StringTrack (per-track analysis host), TrackSwitcher + useTrackSwitch + TrackLight (changing tracks right of the beam), OverviewStrip (the song strip, which frames the selection), useSelectionLight + RemovedNote (what is selected), LiveTrack/LiveTake (recording), FlowStage + flowRenderer (WebGL2), flowParams (`STRING_MODE`, the look, set in this file only), flowLine/voices/echoes, flowLines worker, frameStats |
| `classification/` | InstrumentClassificationService, ModelCache, essentiaLoader, melSpectrogram, resample, instrumentIcons, worker |
| `transcription/` | TranscriptionService (Whisper speech-to-text, powers the Lyrics bottom sheet), MelodyExtractor (basic-pitch melody transcription), decodeNotes (model output to notes), worker |
| `notes/` | What one edits as one thing (spec 013): getEvents (the notes, chords or hits of a track with their phrases, worked out from melody and onsets, never stored), phrases, useNoteEvents, useFinerNotes (analyses tracks from before spec 013 again when they are edited) |
| `arrange/` | What is known about a recording, laid out by the clips of its track (spec 013, decision 5): arrangePercepts (the picture, in the line worker), arrangeTimes (beats, notes, lyrics). And the edits as plain functions: placedNotes (where each note is heard, and what belongs to it), noteSelection (note, phrase, section, track at the beam), operations (remove, restore, move, volume, pitch, length), findSplit, arrangeSong (all tracks: time is taken out or put in), arrangeTrack (one track, the rest stays), fades, both on arrangeParts (cuts each track at its own notes), restoreInPlace, getPart (what a track plays, with its notes), songBeats (the grid of beats, also where their track is silent), useBeats (`beats` are those heard, for the picture; `grid` goes on through silence, for edits and the count-in), getSongGrid (that grid outside of React) |
| `selection/` | What the user is at: trackInFocus (the one track that effects and edits are about), selectedNotes (for the picture, while the edit sheet is open), keptSelection (stays when it closes, for the agent) |
| `rhythm/` | RhythmAnalyser (essentia `RhythmExtractor2013` + `OnsetRate`), tempo (confidence threshold + predicates), findBeats, selectBeatTrack, planCountIn |
| `export/` | useExportMix ("Export mix": waits for pitch renders, one export at a time), renderMix (all audible tracks in one offline context), audibleTracks |
| `agent/` | The mix agent (spec 012, notes and arrangement in spec 013): AgentSession (conversation and loop), AgentChat (requests as the sheet shows them, outlives the sheet but not the project), AgentBottomSheet, AgentTransport and serverTransport (the way to `/api/agent`), signIn (Google through Netlify Identity, only for the agent), editTool (edits to commands), arrangingEdits (edits of notes and of the arrangement, with the functions of `arrange/`), SongDraft (the song while the edits of one call build on each other), SongKnowledge (notes, beats, playhead and selection, from the app or made up by a test), describeProject and describeSong (what the agent sees), projectChanges (what a request changed, taken from the project, never from the reply). Only the components and `useAgentChat` import React |
| `project/` | ProjectHistory (edits, undo), checkEdit, projectPageReducer, projectPageEffects (upload, load, autosave, audio restore), checkClips, projectFile + projectFileContent (the `.mawimbi` file), useSaveProjectFile |
| `workstation/` | ProjectPage, Workstation layout, Toolbar/FloatingToolbar, Mixer, Channel, bottom sheets (Mixer/Toolbar/Lyrics/Effects/Edit/Recording; the agent's is in `agent/`), useNoteEditing + useAudition (the edit sheet: selection, edits, playing them), useTrackArranging and useSongEditing (its second page, and all tracks at once), CountIn, workstationEffects (workflows) |
| `home/` | HomePage, ProjectList, StorageUsage, useOpenProjectFile |
| `settings/` | SettingsPage |

`server/` holds what runs outside the browser: `agentHandler.ts` (a web-standard request handler that holds the key and calls Claude), `agentRequest.ts` (model, effort and tool, shared with the evaluation), `agentInstructions.ts` and `identity.ts` (asks Netlify Identity whether the sender is invited). `netlify/functions/agent.ts` puts them on the live site. In development Vite serves the handler with a stand-in for Identity (`agentDevServer.ts`): "Sign in with Google" lets everybody in there. The key is `MAWIMBI_CLAUDE_KEY`, in the environment, in `.env.local` or in Netlify. Tests use a scripted answer and need none. After a deploy, or a change to Identity: `node scripts/check-agent-live.mjs`.

When adding a feature, create a new directory under `features/`, add it to `FEATURE_LAYERS` in `eslint.config.js`, and co-locate everything. Cross-feature imports use relative paths (`../../playback/PlaybackService`).

### Design Principles

What the app rests on:

- **Every edit is a checked command, whoever makes it.** The screen and the agent change a project through `edit(commands)`, by the same functions and the same rules. There is no second way for either of them.
- **The recording never changes.** An edit is a plain function from clips to clips. Sound at another pitch or length is rendered from the original.
- **What is heard live and what is exported come from the same code** (`playClips`, `EffectsChain`'s maps). Where a track is built twice (`MixerService` and `renderMix`), a change to one belongs in the other.
- **Analysis is in the recording's own time,** and laid out by the clips afterwards (`arrange/`).
- **Features depend on each other in one direction.** The layers are listed in `eslint.config.js` (`FEATURE_LAYERS`), and lint enforces them: shared code, then sound, analysis and storage, then notes, arranging and selection, then the project and its export, then timeline, picture and agent, then the pages with the workstation. A feature may use its own layer and those below. If something is needed from above, move what both need down, or pass it in. Do not add an exception. Tests are free to combine features.
- **A fallback says that it was taken,** in the console, and to the user where it changes what they can do.

How state is kept:

- **Signal ownership.** Every signal has exactly one owning service or module. Only the owner writes to it. Signals are private (one exception: `TrackService.getSignals()` hands out the writable per-track signals, which `useChannelControls` and `useEffectControls` write for live feedback, and `useTrackControlsSync` after undo/redo); consumers use one of two channels:
  - **Plain getters** (`service.playbackState`, `getPixelsPerSecond()`) — snapshot read, no subscription. For tests, workflows, event handlers.
  - **`signals` accessor** (`service.signals.playbackState`) — exposes a `ReadonlySignal` for reactive consumers. Only used inside bridge hooks that call `useSignals()`.
- **Services as state machines.** Services define their own state, transitions, and guards, and silently reject invalid transitions. Callers use service functions (`play()`, `arm()`), never direct state manipulation.
- **Where state belongs.** What should be saved or undone belongs in the project. What is live belongs in a signal (decided by the owner, 2026-12-28).
  - *The project* changes only through its reducer (`ProjectHistory`). An immutable record is what makes undo, saving and the agent's edits work.
  - *A signal* belongs to the service or module that owns the state: playback, recording, the position, the zoom, the selection, a job's progress. It re-renders only the components that read it. That helps only if few and small ones read what changes often: for something derived from the position, use `usePlaybackPosition`, which re-renders only when the result changes.
  - *State of one part of the screen only,* such as which sheet is open, is neither. It is `useState` there.
  - *Three plain stores* are read with `useSyncExternalStore` instead of signals: `ProjectHistory`, `TrackAnalysisCache` and `AgentChat`. Each change there has to be a new object. They work, so leave them, but use a signal for anything new.
  - **Volume, mute, solo and effects are in two places on purpose:** in a signal of `TrackService`, which the sound follows while one drags, and in the project once one lets go. The project is the truth. After undo, `useTrackControlsSync` writes it back to the signal. Do not add another pair without need.
- **Bridge hooks translate signals to React.** Each signal owner has a co-located `use*` hook that calls `useSignals()`, reads `service.signals.*`, and returns plain values plus action callbacks. Components never import signals directly.
- **Workflows coordinate, services don't.** When a user action spans multiple services, a workflow hook (`useMicrophone`, `useCountIn` in `workstation/workstationEffects.ts`) calls the services in sequence. Prefer a direct call in a workflow over a reactive chain (signal → effect → service → effect) when the trigger is already known.
- **Encapsulation.** Raw writable signals, repositories (`AudioSourceRepository` in TrackService, `AudioChannelRepository` in MixerService), and helpers stay private to their service. Never read `.value` on a signal obtained outside a bridge hook.

### Services

**PlaybackService** (`features/playback/`) — Playback state machine: `stopped → playing ⇄ paused → stopped`. Signals: `playbackState`, `transportTime`, `totalTime`, `isPlaying`. API: `play()`, `pause()`, `stop()`, `togglePlayback()`, `rewind()`, `seekTo()`. Auto-rewinds when playing from the end of the timeline. `pause()` puts the position back to what was heard last, because the transport runs ahead of the speaker.

**RecordingService** (`features/recording/`) — Recording state machine: `idle → armed → recording → idle`. Signals: `recordingState`, `isCountingIn`, `isRecording`, `isMonitoring`, `monitorVolume`. Encapsulates `MicrophoneService` (Tone.UserMedia wrapper) and `WorkletRecorder` (AudioWorklet PCM capture; falls back to `Tone.Recorder`, with a console warning, if worklet init fails). API: `arm()`, `disarm()`, `toggleArm()`, `startRecording()`, `stopRecording()`, `startCountIn()`, `stopCountIn()`, `isTransportLocked()`, `prepareMicrophone()`, `closeMicrophone()`, `getLoudness()`, `getMicrophoneSource()`, `enableMonitoring()`, `disableMonitoring()`, `setMonitorVolume()`, `startOverdubRecording()`, `stopOverdubRecording()`, `discardRecording()`, `createMagnitudeSource()`. The `armed` state models the GarageBand workflow: arm, position, then play to record.

**TrackService** (`features/tracks/`) — Track creation/restoration, per-track `volume`/`mute`/`solo` signals (auto-synced to mixer channels via internal effects), computed `mutedTracks`. Encapsulates `MixerService` (`TrackPlayer` → `EffectsChain` → `Tone.Channel` → `SpaceSend` per track, and one `SharedSpace`). A track that mute or solo silences stops after a second (`AudioChannel.rest`), so its effect nodes come and go. Loudness normalization on upload. `focusSignals.ts` (same directory) owns focused track IDs.

**AudioService** (`features/audio/`) — Singleton that bootstraps the Tone.js context and creates PlaybackService, RecordingService, TrackService, InstrumentClassificationService, TranscriptionService, AnalysisWorkerClient and TrackAnalysisCache. `AudioService.startAudio()` is invoked once by the `AudioStartup` component on mount; it waits for a user gesture to start the AudioContext. Don't call it elsewhere.

Audio flow: upload → `TrackService.createTrack()` (decodes the `AudioBuffer`) → `Tone.Transport` controls playback.

### State Management

- **Project state** (`features/project/projectPageReducer.ts`): track list and metadata. `ProjectHistory` holds the open project and its undo steps. User edits go through `edit(commands)` (`useProjectEdit`), which checks them, applies all or none, and makes them one undo step. Edits with the same `requestId` join into one step while it is the latest. What the app reports itself (a new track, an instrument, a tempo) goes through `dispatch` (`useProjectDispatch`); of these only a new track can be undone. A new edit needs a rule in `checkEdit.ts` and a reverse in `reverseProjectAction`. Persistence lives in `projectPageEffects.ts` (`useLoadProject`, `useAutoSave`, `useRestoreAudio`, `useUploadFile`) backed by `ProjectStorageService` (IndexedDB via `idb`).
- **Workstation UI state**: active bottom sheet (mixer/lyrics/effects/edit/recording/agent) and `isRecording` are local `useState` in `Workstation.tsx`. Zoom (`pixelsPerSecond`) is a signal in `timeline/zoomSignals.ts`, clamped to 50–800 px/s.
- **Playback/recording/track state**: owned by the services above.

### Routing

React Router 7 (library mode) in `src/App.tsx`: Home (`/`), Project (`/project/:id`), Settings (`/settings`), and a 404 catch-all.

## Non-Obvious Patterns

### Reducer actions are tuples
The project reducer uses `[ACTION_TYPE, payload?]` tuples, **not** `{ type, payload }` objects:
```ts
dispatch(['ADD_TRACK', { trackId, fileName, duration, volume }]);
edit([['MOVE_TRACK', { fromIndex, toIndex }]]);
```

### Mixer displays tracks in reverse order
`Mixer.tsx` reverses the track array for visual stacking. Drag-and-drop indices are converted back before editing with `MOVE_TRACK`, so callers always deal with logical (non-reversed) indices.

### @dnd-kit is PointerSensor only
`Mixer.tsx` registers only `PointerSensor` (not `MouseSensor` or `TouchSensor`), intentionally, to unify pointer events across devices.

### Volume slider uses dB conversion
Channel volume (slider 0–100) is converted to decibels by `sliderToDb` (`tracks/sliderDb.ts`): `20 * Math.log((value + 1) / 101)` — not in components. `getChannelVolumeDb` (`channelVolume.ts`) adds the normalization and stereo gain for `MixerService`. `MicrophoneService`'s monitor volume slider (spec 005) reuses the same formula, then `Tone.dbToGain()` to get the linear value `Tone.Gain`'s `gain` param expects (unlike a channel's volume, which is already a dB-unit param).

### Intentional dependency omissions in hooks
Several `useEffect`/`useCallback` deps arrays intentionally omit stable refs (services, `dispatch`) with `eslint-disable-next-line react-hooks/exhaustive-deps` comments. Don't "fix" these — adding the deps causes spurious re-runs.

### Tone.js context is not the native AudioContext
`Tone.getContext().rawContext` returns a **wrapper**, not the native `AudioContext`, and connecting wrapper-created nodes to native nodes throws a "value with the given key could not be found" registry error (why: `kb/domain.md`, "Audio engine"). Code that needs native nodes (`WorkletRecorder`/`RecordingProcessor` and the live analysis tap, `magnitudeSource`) extracts the real native context via the wrapper's private `_nativeContext` field and creates **all** nodes in the chain on it. If `_nativeContext` is unavailable, fall back to `rawContext` directly. See `AudioService`, and `RecordingService.initializeWorkletRecorder()` for the established pattern.

### `Tone.Transport`/`Tone.getContext()`'s static exports go stale after `Tone.setContext()` — resolve fresh, don't hold onto them
A static Tone.js export binds to whatever context was active at *import* time; calling `Tone.setContext()` later doesn't move it. `Tone.Transport` kept driving the old context's transport after a context switch — timeline scrolled with no sound (#133) — and symmetrically, any node created *before* `setContext()` lands on the original default context, which `Transport.start()` on the new context never resumes (the recorder captured silence, #134). Always call `Tone.getTransport()`/`Tone.getContext()` rather than the static exports; `AudioService` resolves both once at construction (since #135) and every service reads its own cached field instead of re-deriving them later.

### `decodeAudioData` detaches the `ArrayBuffer` it's given
Calling it consumes the buffer — persisting that same reference afterward silently writes empty bytes. Uploads once appeared to save to IndexedDB but restored as nothing (#260). Clone the buffer (`.slice(0)`) before decoding whenever the raw bytes are also stored elsewhere.

### A disconnected Web Audio subgraph stops rendering entirely — its params and any buffered audio freeze mid-value
Bypass-via-disconnect (the pattern spec 004's per-track effect chains use) means a node reconnecting from bypass still holds whatever wet/feedback values it had when it was disconnected, plus up to a delay line's worth of stale buffered audio. `EffectsChain` therefore *snaps* (never ramps) params on (re)activation — the node was silent going in, so there's no zipper-noise risk — which also instantly attenuates any stale delay-line replay down to the new amount (#492). Ramp only for changes made while the node is already live and connected.

### `Tone.UserMedia.open()` hardcodes its `getUserMedia` constraints, with no override API
Low-latency mic capture needs echo cancellation/noise suppression/AGC off, mono, and `latency: 0` — none of which `Tone.UserMedia.open()` exposes a way to set. `MicrophoneService` instead calls `navigator.mediaDevices.getUserMedia()` directly with those constraints and injects the resulting stream into `UserMedia`'s private `_stream`/`_mediaStream` fields (#219). Fragile across Tone upgrades by construction — recheck this workaround on every Tone version bump.

### `Tone.BitCrusher`'s constructor options type omits `wet`, though the node has one
Its two overloads are `(bits?: number)` and `(options?: Partial<BitCrusherWorkletOptions>)` — and `BitCrusherWorkletOptions` descends from `ToneAudioWorkletOptions`, *not* from `EffectOptions`, so `wet` is missing from the type even though `BitCrusher extends Effect` and the runtime constructor accepts it (`Effect`'s constructor reads `options.wet`). Passing `{ bits, wet, context }` is a `tsc` error, not a runtime one. Set it on the param instead — `crusher.wet.value = wet` — rather than casting the options object; both `EffectsChain.ensureNode` and `renderTrackOffline`'s `buildEffectsChain` do this (#558). Worth checking the declared option type before assuming any worklet-backed Tone effect takes the full `Effect` option set.

### Check whether a new effect connects asynchronously before mapping its wet to 1.0

`Tone.BitCrusher` passes no sound on its wet path until its worklet module has loaded, while the dry path is already turned down. At wet 1.0 the first activation in a session silences the track for a moment, which is why `CRUSH_MAX_WET` is 0.8 (`EffectsChain.ts`, PR #578).

### A track is a list of clips, and only `getClips(track)` says what plays when

A clip is a piece of the recording at a place in the song (spec 013). Without `Track.clips`, the track is its whole recording at `startTime`. Do not read `startTime` to place sound. `playClips` plays the clips, live (`TrackPlayer`) and in the export (`renderMix`), so anything about how clips sound belongs there and nowhere else. A new field of a clip goes into `Clip`, `checkClips` and `pickClip`. If an older Mawimbi would play it wrongly, the project file needs a new version.

`length` is that of the recording. With `stretch`, a clip lasts longer or shorter in the song, so take its end from `getClipEnd` and turn times with `getPlacement` and `toSongTime`. `start - offset` alone is wrong for such a clip.

### What the analysis finds is in seconds of the recording, not of the song

Percepts, notes, onsets, beats and lyrics are stored for the whole recording and never change with an edit. Before they reach the screen, or a seek, they have to go through `features/arrange/` with the clips (`useClips(track)`, which keeps its array until they change). One moment of a recording can be heard twice or not at all, so adding an offset is not enough. Test data has to fit together as well: percepts that are longer than the track's `duration` are cut off there.

### Do not render with an audio worklet that brings WebAssembly

Chromium never gives back the memory of an offline context with one, not even after a garbage collection. After about 125 of them, `startRendering` no longer answered, so 125 taps on a pitch button ended all of it until a reload (#671). `pitch.worker.ts` therefore runs the processor of signalsmith-stretch in an ordinary worker, once for all renders, by standing in for the worklet's globals. It relies on how the library is built, so check it after an update (`e2e/track-pitch.spec.ts`, `scripts/check-pitch-build.mjs`).

`schedule` of that library drops every change that is not older than the current time, which is 0 there. `renderPiece` therefore begins its first change at -1. With 0, the second one replaces it without a word, and the sound comes out early.

### Never start all sources of a track at once

Chromium goes through every source that is still to come for each 3 ms of sound. 2,000 of them let the sound fall to less than half speed, and an export of 1,000 took 20 times as long. `ClipPlayback.schedule` therefore starts only the next 4 seconds. Live, `TrackPlayer` calls it once a second on Tone's timer. In the export, the context is suspended once per second. That is why `renderMix` hands Tone a native `OfflineAudioContext`: Tone's own has no `suspend`.

### What is scheduled too late begins late, but keeps its length

A source with a start in the past begins as soon as it can, from its given offset. So the first clip came some milliseconds late and the later ones did not, which put them out of phase (measured). It happened because Tone tells of a start only when its timer runs next, after the page has drawn the press of play. So start the transport only with `startTransport`, which tells of it at once. If `TrackPlayer` is late all the same, it joins in where the transport is by then, so tracks and takes stay in step.

### What pauses must stay connected for a moment

A browser stops working on nodes that nothing plays into. A change of volume that was under way then stays where it was, for good: a track was 2 dB too loud after a pause right after the first play. `TrackPlayer` plays silence along until a second after it stops.

### Set a gain's `value` as well, not only its first event

`setValueAtTime(0, begin)` can take effect one sample after a source that starts at `begin`. Until then the gain is 1, so one sample came through at full level: a click, and only where the sound is not at zero there. `ClipPlayback.setLevels` sets both.

### A track has two sounds: the original and what is heard
`retrieveAudioBuffer` returns the original, which melody, rhythm, instrument, lyrics, gain and the fader are made from. `getPitchState(trackId).sound` is what plays now, and is `null` while a track that was loaded shifted is rendered. What shows the sound has to use the second.

Notes with their own pitch or length are on top of that: `TrackPieces` renders each from the original, and `retrieveSound(trackId)` gives the recording and these pieces, which is what plays and is exported. An edit is only heard once its pieces are ready. Until then `getPiecesState(trackId).clips` are the ones from before, and `whenSoundReady` waits for them. A change that makes one of the two wait for the other has to be in one `batch`, or an export in between gets the old notes.

### The selected note follows from the beam, and is never stored

The edit sheet selects the last note that began at `transportTime`, so stopping, scrubbing and stepping all select, and nothing can disagree with the picture. Only while an edit is played, or where two notes begin together, `useNoteEditing` pins one. An edit is played when the clips have changed, not when a button is tapped, which is why undo is heard too. Which track it is about is `trackInFocus`: it lasts as long as the project is open, and changes nothing one hears.

### `transportTime` is not a clock
The `transportTime` signal is written by the scrubber animation loop, which only runs while `playbackState === 'playing'` — it does not advance otherwise. At least four bugs came from trusting it outside playback (#130, #153, #211, #217). Code that needs the real position (recording elapsed time, workflows) must call `playback.getEngineTime()`; this is also why count-in always starts playback even with zero lead-in.

### `transport.seconds` can read just below zero
Tone adds up fractions, so at the beginning of the timeline, after a stop, it now and then reads -8.9e-16. A player refuses a start time below zero, and a take that began there was thrown away with only "Recording failed" to show for it. Take a position from `playback.getEngineTime()`, which never goes below zero, or clamp it as `RecordingService` does.

### React Compiler must stay disabled
`babel-plugin-react-compiler` sits in devDependencies but is deliberately not wired into `vite.config.ts` — enabling it breaks `@preact/signals-react` reactivity (why: `kb/decisions.md`, 2026-02-22). Signal reactivity comes from `useSignals()` in bridge hooks instead; don't wire it in as a "modernization".

### A React state update inside `useTimelineScroll` kills the timeline's signal subscriptions
Adding *any* `useState` whose setter fires from an effect in this hook (directly, or via a hook it calls) once left the component around it no longer re-rendering on `playbackState` changes: the audio engine keeps responding while the component reads stale values, which is the #114 class. Even a bailed-out update (setting the same value) did it. It surfaces as unrelated-looking assertion failures (`isPlaying` still true), never as a reactivity error (#571). Every piece of state this hook needs is therefore held in refs; per-frame consumers derive what they need without React.

### Unmounting the timeline must not stop a track's analysis
`useTrackAnalysis` does more than feed the picture: it restores or runs the percepts, melody and rhythm of its track, and tempo, effects and persistence depend on that. Every track needs one mounted component that calls it, also when there is nothing to draw on (no WebGL2). That is `StringTrack`, which renders nothing (#614).

### Workers loading TF.js need the window polyfill first
`src/shared/workerWindowPolyfill.ts` aliases `globalThis.window = self` and must stay the **first** import in any worker that loads `@spotify/basic-pitch` (see `analysis.worker.ts`) — TensorFlow.js references `window` in its setTimeout mechanism and throws `window is not defined` in worker scope otherwise (PR #394).

### A new track counts as saved only after `useStoreTrackAudio` says so
IndexedDB writes fail when storage is full, and an unawaited one fails silently (#632). Store the audio of a new track through this hook, which warns the user, and report success only if it returns true. A message that must be read is `isLasting`, with a key of its own: another message with the same key replaces it. Changes to the project itself are covered by `useAutoSave`, which warns once until saving works again.

### CSS Grid items get z-index stacking contexts; absolutely-positioned pseudo-elements don't
A grid item's `z-index` — even `0`, even with no `position` set — creates a stacking context per the CSS Grid spec; an absolutely-positioned `::before`/`::after` sibling with `z-index: auto` does **not**, and paints in plain DOM order instead of sharing the items' level. So any absolutely-positioned overlay inside a `z-index`-using grid/flex container needs an explicit `z-index` above the items'. An asymmetric bug of this kind shipped once (fixed in PR #456).

### Global shortcuts must leave text fields alone
`useKeypress` listens for `keyup` on the window, so without its check for `input` and `textarea`, a space typed in the agent's field started playback. Any new global key listener needs the same check.

### Two single-class modifiers on the same element don't "compose" — the later-declared one wins
When JS applies two modifier classes of equal specificity to one element (e.g. a "muted" and an "in the background" class, both setting `opacity`), CSS doesn't merge or prioritize by "logical" intent — whichever rule is declared later in the stylesheet wins outright for that property, regardless of which class name reads as more specific in the component. A combined selector (`.a.b { ... }`) has strictly higher specificity than either alone and wins independent of declaration order — use it whenever two modifier classes can legitimately land on the same element and one must dominate. Caught in code review before shipping (spec 004 milestone 2, #490).

### Radix Slider's `onValueCommit` is not a release event
It only fires when the *released* value differs from the value at drag-*start* (`@radix-ui/react-slider`'s `handleSlideEnd` compares against `valuesBeforeSlideStartRef`, not "did any movement happen") — press the thumb and release without moving, and it never fires (empirically confirmed across five release variants). The same comparison also means a **round-trip drag** — away from a value and back down to that exact value before releasing — never fires it either, even though the interaction clearly "changed the value" while in progress; this is not just the zero-movement case, and is easy to miss because nothing about the app's own code hints at it (confirmed only by reading Radix's source and reproducing with a real drag in the browser, not by unit tests — kb/verification.md). Never use it as the "end" edge of press-driven UI state (the stuck timeline-focus bug) or as the sole teardown trigger for anything that must always clear when a drag ends (the stuck live-preview-overlay bug, mawimbi#551, `EffectsBottomSheet.tsx`). Drive begin/end from the pointer lifecycle instead: `pointerdown` (primary button only — a right-click's pointerup is swallowed by the context menu) paired with `pointerup`/`pointercancel`/`lostpointercapture` on a wrapper (they bubble out of Radix's pointer capture), plus an unmount cleanup for the component disappearing mid-press. The pattern has two established instances: `useChannelControls.ts` + `Channel.tsx`'s `.channel__volume` wrapper (transient focus state), and `useEffectControls.ts`'s `endDrag` + `EffectsBottomSheet.tsx`'s `.effects-bottom-sheet__sliders` wrapper (tearing down the live preview overlay, mawimbi#551) — reach for the same wrapper-pointer-events shape for any new "must run when a slider drag ends" requirement, value-changed or not. When the value being committed is *persisted* state rather than a transient flag, pair the pointer-lifecycle end with a direct call from the value-changed commit handler too (don't rely on either alone) — `commitAmount` in `useEffectControls.ts` calls `clearTrackPreview` directly for the ordinary value-changed release, while `endDrag` covers the round-trip and any other release Radix doesn't consider a "commit." The same "interaction ends without an event" gap still applies when something *external* interrupts the drag (the drawer force-closing mid-press, e.g. arming for recording, or cycling to another track): `useEffectControls.ts`/`useChannelControls.ts` (#493 and its follow-up) cover this with a per-field dirty flag set on live update and cleared on commit, flushed to a dispatch from an unmount/track-change effect cleanup.

### Radix Slider must be `value`-controlled, not `defaultValue`, once anything external can change its bound value
`defaultValue` only seeds the initial render — Radix owns the thumb position internally after mount and ignores further `defaultValue` changes, even though a `value` *prop* passed on every render would update. This is invisible until something other than the user's own drag needs to move the slider: `Channel.tsx`'s volume fader shipped as `defaultValue={[volume]}` and worked fine because nothing but the user's own drag ever changed `volume` — until undo/redo needed to revert a committed volume change and the fader silently stayed put while the audio and every other read of the signal updated correctly (the signal write itself was never in question; only the rendered thumb position was stale). Switched to `value={[volume]}`; the round-trip (`onValueChange` → write the live signal → re-render via `@preact/signals-react`'s auto-tracking → fresh `value` prop) already works because the component re-renders reactively on the signal write, so controlling the slider costs nothing during a normal drag — it only matters for external updates. Any slider bound to a signal that undo/redo, restore, or another user's action can update out from under the current interaction needs to be controlled from the start.

### Never put a `<button>` in a `<label>` that also holds a Radix control — the label forwards every click to it
A `<label>` resolves its *control* to its first **labelable** descendant (`button`, `input`, `select`, `textarea`, …), and a click anywhere in the label that isn't interactive content fires a synthetic click on that control. Radix's slider root is a `<span role="slider">` — **not** interactive content and not labelable — so a label wrapping one is inert *until* a labelable element joins it, at which point every click and drag on the slider (and on the label's own text) silently activates that element. Shipped exactly once: the effects drawer's row was a `<label>`, and adding the Echo subdivision buttons made `label.control` the quarter-note button, so every Echo fader drag toggled tempo sync — changing the audible delay, adding an undo entry and kicking off an offline re-render (#560, `/code-review` on PR #582). The rows are plain `<div>`s now, which costs nothing: the label never associated with the slider anyway. **jsdom does not model this forwarding** (`element.click()` on the slider span does nothing), so it cannot be caught by unit tests behaviourally — assert the structure at unit level (`group.closest('label')` is null) and the behaviour in e2e. Reproduced in Chromium against a minimal `label > span[role=slider] + button` page before fixing.

### A Radix Slider caches its bounding rect at slide start — any layout change mid-drag corrupts the mapping
`SliderHorizontal` stores the slider's `ClientRect` in a ref on slide start and clears it only on slide end, so every pointer event for the rest of that gesture maps to a value through the *old* geometry. Anything that resizes the slider mid-drag — a sibling mounting next to it, a container reflow — silently skews the committed value with no error: the effects drawer's subdivision control appearing when a tempo estimate lands (tens of seconds after upload, i.e. while a user is plausibly already dragging) narrowed the Echo slider, and a release at the visible right end committed ~66 instead of 100 (#560, `/code-review` on PR #582). Hold layout that depends on async state until the gesture ends — `EffectsBottomSheet.tsx` latches the control's visibility off the same wrapper pointer lifecycle that drives `endDrag`.

### A CSS Grid `auto` track does not collapse its gap when it holds nothing
An empty `auto` track has zero width but the `gap` *before* it still applies, so declaring an extra column on a rule shared by several rows shortens the other rows' content by the gap and misaligns their right edges. Measured in Chromium while adding the Echo subdivision column to `.effects-bottom-sheet__effect`: `56px 1fr auto` gave the non-Echo sliders 280px ending at x=356, versus 292px ending at x=368 under `56px 1fr` (#560, `/code-review` on PR #582). Put the extra track on a modifier class scoped to the row that actually has the item (`.effects-bottom-sheet__effect--synced`).

### `Tone.FeedbackDelay`'s `maxDelay` defaults to 1 second, and the native `DelayNode` clamps rather than errors
`maxDelay` sizes the underlying delay line at construction and cannot be raised afterwards; a `delayTime` beyond it is silently clamped, so the echo plays at the wrong time with nothing reporting a problem. This became reachable with tempo-synced Echo (#560): a quarter note below 60 BPM exceeds 1 s, and essentia estimates down to 40 BPM (1.5 s). Every `FeedbackDelay` in this app is constructed with an explicit `maxDelay: ECHO_MAX_DELAY_SECONDS` (`echoSync.ts`, 2 s — a quarter note at 30 BPM); `selectEchoDelaySeconds` clamps to the same constant, so the two can't drift apart.

### Never make a `Tone.Channel` in an offline context
Its solo registers in a static map by context, and disposing it leaves the context there, with the memory of the whole render. `renderMix` uses `Tone.PanVol`, which is a channel without solo. It must otherwise build a track as `MixerService` does: what changes the sound there belongs in both.

### `pointer-events: none` hides from pointers only
A control behind an "hidden" overlay class that only sets `pointer-events: none` (e.g. the toolbar's `toolbar-sheet--hidden` while a content sheet is open) is still focusable and keyboard-activatable — Enter/Space on the focused button fires its `onClick`. Don't treat "behind an open sheet" as unreachable; state that must survive such activation needs its own guard (the stale-edit-focus bug fixed in the #488 tuning session). In e2e, `locator.evaluate((el) => el.click())` models this keyboard path through a pointer-blocked element.

### A track's IndexedDB stores are one list (`TRACK_DATA_STORES`), not several hand-maintained ones
`ProjectStorageService.ts`'s `deleteProject`, `deleteTrackData` (one track, most commonly undoing an upload) and `restoreTrackData` (redoing it) all work from one `TRACK_DATA_STORES` array. Before mawimbi#540 single-track deletion had its own list, which had already drifted: every deleted track orphaned a melody row. **When adding a persisted per-track store, add it to `TRACK_DATA_STORES`**, never a standalone delete at one call site.

### Whatever is added to a track must also be read from a project file

`parseTrack` (`projectFileContent.ts`) returns only the fields that it knows, so a new field of `Track` is saved in a project file but lost on opening until it is added there. `FULL_TRACK` in `projectFile.test.ts` is typed `Required<Track>` to make the compiler ask for it. The field must be optional: files saved by any earlier version have to open, and `e2e/fixtures/project-v1.mawimbi`, `project-v2.mawimbi`, `project-v3.mawimbi` and their tests may only be added to. What an older Mawimbi could not play correctly without knowing it needs a new format version instead.

### An IndexedDB transaction ends while it waits for anything else
As soon as it has no request pending, the browser commits it. Reading a file or decoding between two writes therefore breaks "all or nothing". `addProject` keeps its transaction busy with small reads until the sound of the next track is there. That is what lets it hold one track in memory at a time and still leave nothing behind when storage is full.

### Undoing an upload deletes the track's rows, so redo must write them back
The rows of a removed track are deleted at once. Redo brings the track back from memory, so it looks and sounds right, but without its rows it is empty and silent after the next reload: data loss that nothing reports. `deleteTrackData` therefore returns what it deleted, and `useStoredTrackData` (`projectPageEffects.ts`) holds it for the session and writes it back when the track returns. Its jobs run one after the other, because a quick undo and redo would otherwise overtake each other. Test persistence by reloading, not by looking at the page after redo.

### A restore path must read each persisted row independently
`useTrackAnalysis` loads a track's percepts, melody and rhythm rows together, but decides about each on its own. The rows are separate fire-and-forget writes, so any of them can be missing. An earlier version looked at the small rows only when the large one was present, and re-ran seconds of essentia (mawimbi#568) and Basic Pitch (#579) on every load, with nothing reporting a problem. A new per-track store needs its own independent read for the same reason: the restore path is the second half of adding a store, not a follow-up.

### `restoreTrack` fires the same `onTrackCreated` hook `createTrack` does — anything hooked there re-runs on every page load
`TrackService.createTrack` and `restoreTrack` both end with `this.onTrackCreated?.(trackId, audioBuffer)`, and `AudioService` hooks instrument classification to it. A restored track therefore re-ran the full essentia + ONNX pass on every reload to recompute a label already sitting on its track record, because the service's cache is in-memory only (there is no `classifications` store). The fix shape is a persisted-result short-circuit *seeded before* the restore, not a check inside the hook: `useRestoreAudio` calls `classificationService.hydrate(trackId, track.instrument)` before `restoreTrack`, and `classify()`'s existing `done` check does the rest (mawimbi#584). Any future per-track background job hooked to `onTrackCreated` needs the same treatment — the hook alone cannot tell a first upload from a reload, and nothing about the call site hints that it runs twice in a track's life.

### Background results reach React only as new objects, through a subscription
`InstrumentClassificationService` is signals-backed, so its results re-render the workstation by themselves. `TrackAnalysisCache` owns no signal: read it through `subscribe` (`useTrackAnalysis` does with `useSyncExternalStore`, `useTempoSync` with one read before subscribing, for data that landed first). Every setter stores a **new** object. A write in place looks to React like no change at all, and the result never reaches the screen although it is cached and saved (#559).

### An idempotence guard written with `===` never terminates on `NaN`
A "have I already synced this?" check that compares incoming numbers against stored ones (`useTempoSync`'s `track.tempo?.bpm === rhythm.bpm`) is always false for `NaN`, so a single non-finite value turns dispatch → re-render → dispatch into an unterminating loop — a frozen tab, not a wrong number. The guard is to reject non-finite input before the comparison, not to fix the comparison. Worth doing even when the producer looks safe: real essentia was probed on silence, DC, near-silence, a single click and a sub-second tone and never returned `NaN` (it returns finite values or throws `Empty vector input`), but the cost of the check is one line and the cost of being wrong is the whole tab (#559, `/code-review`).

### A background job's completion callback must check the entity still exists before writing back
A `.then()`/`.catch()` callback of a long-running background operation still runs after the user has deleted the track it was working on. If it writes to IndexedDB then, it leaves a row that nothing ever deletes. Both places that save such results check first: `useTrackAnalysis` (`isDeleted()`: the cache entry is gone, mawimbi#540) and `TranscriptionService` (`isRemoved(trackId)`, #580). Any new job needs the same check, right before the write.

### A cached Transferable payload must be cloned before every `postMessage` transfer, or the cache corrupts itself after the first send
`postMessage(msg, transferables)` detaches `transferables`' underlying `ArrayBuffer`s from the sender once sent — the arrays become zero-length. Caching an expensive-to-compute payload (e.g. a serialized CQT kernel, about 1M trig calls, as the app once did) and reusing the same arrays as the transfer list on a second call empties the cache entry itself, not just what was sent. Clone (`.slice()`) the cached arrays into fresh buffers on each send and transfer the clones, leaving the cache's own copy intact (#542).

### Basic Pitch fails at certain lengths unless silence is added
TensorFlow.js joins the model's windows 16 at a time, and a group of one gives a shader that does not compile. One in 16 lengths above 26 s therefore gave no notes at all, with only an error in the console (#677). `avoidSingleWindow` in `MelodyExtractor.ts` adds silence there. Give sound to the model through `extractMelody` only, and check a new version of the library at 574,785 samples of 22,050 Hz.

### A recording is copied for a worker only when the worker is free
A copy is 85 MB for four minutes of stereo, and a worker holds every message that it has not come to yet. A project that opens with eight tracks asks for all of them at once. Both `AnalysisWorkerClient` and `InstrumentClassificationService` therefore make the copy inside a `JobQueue` (`src/shared/`), and what waits there holds only the `AudioBuffer`. The queue also keeps ONNX from being asked twice at once, which fails with "Session already started". `node scripts/measure-memory.mjs` (after a build) shows the difference.

### An audio worklet must be imported with `?worker&url`
`new URL('./X.ts', import.meta.url)` works in development, where Vite serves transpiled code, but `audioWorklet.addModule()` is not a pattern the bundler knows: a production build ships the file as raw TypeScript, which no browser loads. The fallbacks hid it, so both the recorder and the live analysis were broken on the deployed site only. Write `import url from './X?worker&url'`. `node scripts/check-worklets.mjs` checks the build output, also in CI, and `node scripts/check-pitch-build.mjs` plays a shifted track in it, because the pitch library runs in a worker that stands in for a worklet. The same goes for any fallback: it must say in the console that it was taken.

### An essentia.js `VectorFloat` return value must be `.delete()`d, or WASM heap memory leaks silently with no error
essentia.js's `arrayToVector`/algorithm-call return fields typed `VectorFloat` (e.g. `RhythmExtractor2013`'s `ticks`/`estimates`/`bpmIntervals`, `OnsetRate`'s `onsets`) are embind-wrapped WASM-heap handles, not plain JS values — that's why `essentia.vectorToArray(...)` exists at all, to copy their contents into a real `Float32Array`. Letting a `VectorFloat` reference just go out of scope leaks its WASM-heap allocation for the rest of the session; the essentia instance itself is a `essentiaLoader.ts` module-level singleton reused across every call, and the worker holding it lives as long as the session, so a leak here compounds across every track a user uploads. Caught by `/code-review` on `RhythmAnalyser.ts` (spec 008 milestone 1, mawimbi#567) before it shipped: fixed by explicitly `.delete()`ing every vector handle created or returned from an algorithm call (the input signal vector *and* every `VectorFloat` field of the result, including ones never read into the caller's output — `estimates`/`bpmIntervals` are discarded but still allocated) inside a `try`/`finally`. Any future essentia.js algorithm call that receives or returns a `VectorFloat`/`VectorVectorFloat` needs the same explicit deletion, checked deliberately rather than assumed safe because "it's just a return value."

### essentia's `FrameGenerator` drops silent frames
It leaves them out without a word, so frame counts no longer match the time, and a sparse recording of ten seconds comes out as "too short" (with pure silence, it throws a raw C++ exception number). `essentia.js-model`'s feature extractor uses it. `melSpectrogram.ts` therefore cuts its own frames and calls only `TensorflowInputMusiCNN`; for normal audio the result is identical to the library's.

## Code Conventions

- Functional components only, with `React.memo` for performance-sensitive components
- Prettier with single quotes; 2-space indentation, LF line endings (`.editorconfig`)
- Tests co-located in `__tests__/` directories within each feature
- Reducer action types use `CONSTANT_CASE`; component files PascalCase; hooks use `use` prefix
- **Function ordering:** callers above callees, public before private
- **Small functions:** one responsibility each; no boolean flag arguments — split into separate functions instead
- **No magic numbers:** extract numeric and string literals into named constants
- **Explaining variables:** extract complex expressions into named variables
- **Comments:** explain _why_, never _what_

## Bug Fixes

When fixing a bug, always write a failing test that demonstrates the bug **before** implementing the fix:

1. Write a unit or e2e test that reproduces the bug and confirm it fails
2. Implement the fix
3. Confirm the previously failing test now passes

## Testing

Vitest + React Testing Library, jsdom environment. `setupTests.ts` globally provides:
- A full mock of `tone` (transport, context with `rawContext`, node factories) — prevents Web Audio API initialization in jsdom
- A `react-router-dom` partial mock: `useNavigate`, `useLocation`, `useParams`
- Stubs for `ResizeObserver`, `setPointerCapture`, blob URLs and `matchMedia` (canvas `getContext` does not work in jsdom)

`clearMocks: true` in `vite.config.ts` resets mock call counts between tests. `fake-indexeddb` is available for storage tests.

Tests read service state through plain getters (`service.playbackState`, `getFocusedTracks()`, `getPixelsPerSecond()`), not through `.signals.*.value`.

**On-device debugging:** for ML/audio behavior that only reproduces on the deployed site or a phone (no devtools), use the in-app LogOverlay (`shared/log/`) — it intercepts `console.*` (including worker logs forwarded via a `log` message type) and displays them in an overlay opened from the project header's overflow menu (#278, #279).

jsdom can't verify real CSS: no paint/stacking order, no pseudo-element computed styles (`getComputedStyle(el, '::before')` returns nothing meaningful), no actual layout. A unit test asserting on inline `style.*` objects only proves a value was computed, not that it renders correctly. Visual/stacking/pseudo-element behavior needs a Playwright e2e assertion instead — e.g. `page.evaluate(() => getComputedStyle(el, '::before').zIndex)`.

### E2E Tests

Playwright e2e tests live in `e2e/`; visual regression snapshots in `e2e/__screenshots__/`.

- **Always import `test`/`expect` from `e2e/fixtures.ts`**, never from `@playwright/test` directly — the fixture blocks ONNX model downloads (classification fires on every track creation, so an unblocked upload test pulls ~50MB from essentia.upf.edu) (#367, #368). `uploadAudioFile` also lives there.
- **No blind waits**: use DOM polling / `expect(...).toPass()` instead of `waitForTimeout` (#367, #386).
- **Opening the right view:** a project opens in String mode, so wait for tracks with `expectTracks` (`e2e/helpers/stringMode.ts`).
- **Glob patterns in `page.route`:** `*` does not cross a `/`. `**/models/*.onnx` never matched the nested model paths, so the block did nothing; use `**/models/**/*.onnx`.
- **Reading the String mode canvas:** use `pictureAt`/`readPicture`, not a page screenshot, and assert `expectNotEmpty` before anything else.
- **Reduced motion**: `test.use({ reducedMotion: 'reduce' })` is not honored by the built-in `page` fixture in this environment — use `page.emulateMedia()` (PR #457).
- **Pin `Math.random`** in an init script before any visual/color assertion — track colors are randomized across the full palette by design (#21, #36; pattern established in PR #88).
- **Keep `@playwright/test` pinned (`~1.63.0`) to the remote environment's cached Chromium** (revision 1243 under `/opt/pw-browsers`) — the version must match the cached browser revision, so don't accept a bump (Dependabot or otherwise) without first checking which revision the new version expects (incident evidence: `kb/environment.md`).

After implementation changes that affect the UI:

1. Run the e2e tests: `npx playwright test e2e/`
2. If a visual regression test fails because the UI intentionally changed, update the snapshot: `npx playwright test e2e/visual.spec.ts -g "<test name>" --update-snapshots`
3. Commit the updated snapshot(s) alongside your code changes

When all e2e tests fail from one point on, search the log for `[WebServer]` first. Do not edit `src/` while they run: the development server reloads the page in the middle of a test. The remote environment's default Node is older than `.nvmrc`'s, so if something behaves differently here than in CI, run it on Node 26 first.

**In a headless/sandboxed environment (no display — e.g. a Claude Code session):** always use `npm run test:e2e:list` (or pass `--reporter=list` explicitly) instead of the default `npm run test:e2e` / `npx playwright test`. `playwright.config.ts`'s `reporter: 'html'` auto-opens the report in a browser on failure whenever `CI` isn't set — harmless with a real display, but with no browser to open it hangs **indefinitely with no error output**, which is easy to mistake for a genuinely stuck test or app bug. Real CI is unaffected: GitHub Actions sets `CI=true`, which the html reporter's own `open` option already treats as `'never'`.

**Iterating on a single spec quickly:** start the dev server once and reuse it across runs instead of paying Playwright's `webServer` startup cost on every invocation (`webServer.reuseExistingServer` is already configured to detect and reuse it):
```bash
nohup npm start > /tmp/vite-dev.log 2>&1 &
until curl -sf http://localhost:5173 > /dev/null; do sleep 1; done
npx playwright test e2e/your-spec.spec.ts --reporter=list
```

**Touch gestures (swipe scrub, touch drag-reorder):** Playwright's mouse API cannot exercise touch paths — use CDP touch events (`Input.dispatchTouchEvent` via `page.context().newCDPSession`) in a `hasTouch: true` context. For @dnd-kit drags, a small (~5px) initial move activates the PointerSensor and movement must be stepped (~10 steps, ~16ms apart) or collision detection never fires (PRs #92, #97; helpers in `e2e/mixer-reorder.spec.ts` and `e2e/helpers/gestures.ts`).

**Custom pointer gestures (long-press, drag, swipe):** prefer `locator.dispatchEvent('pointerdown', {...})` over driving raw `page.mouse.move()/down()/up()` coordinates. Much of this app's UI is absolutely positioned (drawer-adjusted overlays), so an element's on-screen bounding box can land at unexpected — even off-viewport — coordinates depending on layout state; raw mouse coordinates can then silently miss the element with no error, while `dispatchEvent` targets it directly regardless of geometry.

**One-off scratch specs:** name throwaway verification specs `e2e/zzz-*.spec.ts` (gitignored) so they're easy to spot and don't risk landing in a commit.

**If `tsc`/`vitest`/`playwright` suddenly fail with missing-package errors:** the remote environment's disk reclaimer wipes `node_modules` — not only between sessions but **mid-session**, even while the dev server keeps running. Run `bash scripts/ensure-deps.sh` — it's a no-op when deps are intact and reinstalls cache-first when they're not (`npm ci --prefer-offline --onnxruntime-node-install-cuda=skip`; the npm cache survives the reclaim, and the onnx flag skips a CUDA binary download that 403s in sandboxes). Run it cheaply before kicking off a long test run. The same reclaim events also make `df` misleading (a sudden "no space left" at low "Used" means the per-session write allowance is spent, not the volume) and can silently kill background subagents mid-task — recognize both rather than misdiagnosing them; incident evidence and current figures: `kb/environment.md`.

## Pull Requests

After all tasks are done, commit the code changes, push, and create a pull request with `gh pr create --repo vsandvold/mawimbi` targeting `master`. Include a summary of what changed and a test plan in the PR body. When the PR resolves a tracked GitHub issue, include `Closes #<issue-number>` in the body so merging the PR automatically closes the issue — don't wait for a follow-up step to close it.

PR creation is pre-authorized: this is standing permission (per the Executing Actions guidance on durable instructions) to open the PR once work is committed and pushed, without pausing to ask first.

Then wait for a human to invoke `/code-review` — it's gated to explicit human invocation and the agent cannot trigger it itself. When findings come back, address confirmed ones and push a separate commit for the fixes (don't fold them into the original diff). Only after that, do `/kb write` and push its commit — this way the KB capture can include anything durable that review surfaced.

## Issue Updates

When working on a GitHub issue, comment on the issue after completing work (`gh issue comment <number> --repo vsandvold/mawimbi`) with:

1. **What was done** — summarize the changes made (files modified, new APIs, patterns followed)
2. **Recommended next steps** — concrete follow-up tasks that remain, numbered in suggested order

Closing the issue itself is handled by the PR's `Closes #<issue-number>` reference (see Pull Requests), not by this comment — only close it manually if the PR doesn't fully resolve it.
