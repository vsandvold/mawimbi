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
npm run test:e2e:webkit  # The e2e tests tagged @webkit, in Safari's engine
npm run eval:agent       # Mix agent against its 83 test requests (evals/agent/README.md)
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
- **Tailwind CSS 4** + **shadcn/ui** components (Radix primitives) in `src/shared/ui/`, panels on the drawer of **Base UI** (`shared/bottomSheet/`); dark theme default via `ThemeProvider` (`shared/hooks/useTheme.tsx`); toasts via **sonner** (wrapped by `shared/message.ts`)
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

**Gotcha if a future feature needs them** (running transformers under Node — scripts, SSR, real-inference tests outside the browser — or using sharp): the stub makes imports _resolve successfully to an empty module_, so failures show up as `X is not a function` / `undefined` backend errors at runtime, **not** as a missing-module error at install or build time. If you hit that, delete the corresponding line(s) from `overrides` in `package.json` and run `npm install`. The `file:` overrides are version-independent, so upgrading `@huggingface/transformers` does not require touching them.

## Architecture

The codebase uses a **package-by-feature** structure under `src/features/`. Each feature directory co-locates its service, bridge hook, signals, components, and tests (`__tests__/`). Cross-cutting utilities live in `src/shared/` (hooks, ui, layout, bottomSheet (with panelMotion: what moves along with a panel), dropzone, fullscreen, log, message, encodeWav, saveFile), which know nothing of any feature. `src/App.tsx` + `src/index.tsx` are the routing shell and bootstrap.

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

| Feature           | What it owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audio/`          | AudioService (singleton bootstrap), AudioStartup, useAudioService context, dropouts + SoundStatsLine (sound that came too late, and memory of the tracks, in the log overlay)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `playback/`       | PlaybackService (state machine), usePlaybackService                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `recording/`      | RecordingService, useRecordingService, MicrophoneService, WorkletRecorder, RecordingProcessor, LatencyCompensation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `storage/`        | ProjectStorageService: all reading and writing of IndexedDB, but for RenderStorage, a cache of rendered sound                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tracks/`         | TrackService, useTrackService, MixerService, clips (what a track plays of its recording), clipSegments + playClips (how it sounds, live and exported), soundNote (one note at once, while its pitch is chosen), curves (volume over time, spec 015: ramps to a line of levels), LevelPlayback + LevelCurve (let a level follow it), TrackPlayer (plays clips on the transport, exchanges them and the sound while they play), TrackPitch (pitch of a track), TrackPieces (parts with a pitch, length, Crush or Tone of their own), renderPitch and renderPartEffects (render these), KeptRenders (keeps them for the next opening), EffectsChain, SharedSpace (the one reverb of all tracks), PartSends (echo and space of single clips), MixBus (where all tracks come together, with the effects of the whole mix), echoSync, renderTrackOffline, focusSignals, LoudnessNormalizer, Track types, eventUnit and boundaries (the user's corrections of the notes, stored with the track)      |
| `analysis/`       | What is measured in a track's sound: CQTAnalyser, percepts, AnalysisWorkerClient + worker (percepts, melody, rhythm), TrackAnalysisCache, useTrackAnalysis (restore or analyse, per track), AnalysisProcessor + magnitudeSource (live worklet), usePreviewOverlay + effectsPreview (effect preview), perceptualFeatures (what is measured, and what the picture and the notes are made from)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `timeline/`       | Moving through the song: timelineGesture (what a touch means, by the open drawer; specs 014 and 016) and useTimelineGesture, heldPart (how far a finger has to go), gestureHints (which gestures were used once), useTimelineScroll, scrubGesture, useDragScroll (scrolls instead of the browser while a drawer is open), PhantomScroller, ZoomControls, zoomSignals + useZoom, useTimelineZoom (pinch and wheel), timelineTrackTier                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `stringmode/`     | String mode, the timeline's view (spec 010): StringTimeline, StringTrack (per-track analysis host), LiftedPart (the ring and the text at a finger that holds the selection), GestureHint, TrackSwitcher + useTrackSwitch + TrackLight + TrackTint + swipeTint (changing tracks right of the beam, and the background that scrolls from one track's colour to the next, while Edit or Effects is open), OverviewStrip (the song strip, which frames the selection), useViewGlide (goes to where a tap leads in 0.2 s), useZoomSettle (after a pinch, shows all of the selected part), useSelectionLight + RemovedNote (what is selected), LiveTrack/LiveTake (recording), FlowStage + flowRenderer (WebGL2), flowParams (`STRING_MODE`, the look, set in this file only), flowLine/voices/echoes, flowLines worker, frameStats                                                                                                                                             |
| `classification/` | InstrumentClassificationService, ModelCache, essentiaLoader, melSpectrogram, resample, instrumentIcons, worker                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `transcription/`  | TranscriptionService (lyrics of the vocal tracks, found without a tap: `useAutomaticLyrics` in `workstation/` begins it, `interleaveLyrics` in `arrange/` puts several voices together), whisper (what is asked of the model), findSungParts, toLines, MelodyExtractor (basic-pitch melody transcription), decodeNotes (model output to notes), worker                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `notes/`          | What one edits as one thing (spec 013): getEvents (the notes, chords or hits of a track with their phrases, worked out from melody and onsets, never stored), phrases, useNoteEvents, useFinerNotes (analyses tracks from before spec 013 again when they are edited)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `arrange/`        | What is known about a recording, laid out by the clips of its track (spec 013, decision 5): arrangePercepts (the picture, in the line worker), arrangeTimes (beats, notes, lyrics). And the edits as plain functions: placedNotes (where each note is heard, and what belongs to it), noteSelection (note, phrase, section, track at the beam), operations (remove, restore, move, volume, pitch, length), findSplit, arrangeSong (all tracks: time is taken out or put in), arrangeTrack (one track, the rest stays), both on arrangeParts (cuts each track at its own notes), curves (fades: set, measured, and moved along with time and parts), restoreInPlace, getPart (what a track plays, with its notes), songBeats (the grid of beats, also where their track is silent), useBeats (`beats` are those heard, for the picture; `grid` goes on through silence, for edits and the count-in), getSongGrid (that grid outside of React) |
| `selection/`      | What the user is at: trackInFocus (the mix, or the one track that effects and edits are about), extent (how much of it: all, section, phrase or note), parts (sections and phrases, which of them a zoom shows best, where the beam rests in one), partFinder (the open edit sheet tells the timeline where to rest), partEditor (it changes what a finger holds), clipsPreview (what the picture shows of a change that is not an edit yet), selectedNotes (for the picture, while the edit sheet is open), keptSelection (stays when it closes, for the agent), partPlayer + usePlayToggle (Play is about the selected part while Edit or Effects is open; every way to press Play goes through it), loopMode                                                                                                                                                                                                                                |
| `rhythm/`         | RhythmAnalyser (essentia `RhythmExtractor2013` + `OnsetRate`), tempo (confidence threshold + predicates), findBeats, selectBeatTrack, planCountIn                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `export/`         | useExportMix ("Export mix": waits for pitch renders, one export at a time), renderMix (all audible tracks in one offline context), audibleTracks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `agent/`          | The mix agent (spec 012, notes and arrangement in spec 013): AgentSession (conversation and loop), AgentChat (requests as the sheet shows them, outlives the sheet but not the project), AgentBottomSheet, AgentTransport and serverTransport (the way to `/api/agent`), signIn (Google through Netlify Identity, only for the agent), editTool (edits to commands), arrangingEdits (edits of notes and of the arrangement, with the functions of `arrange/`), SongDraft (the song while the edits of one call build on each other), SongKnowledge (notes, beats, playhead and selection, from the app or made up by a test), describeProject and describeSong (what the agent sees), projectChanges (what a request changed, taken from the project, never from the reply). Only the components and `useAgentChat` import React                                                                                                               |
| `project/`        | ProjectHistory (edits, undo), checkEdit, projectPageReducer, projectPageEffects (upload, load, autosave, audio restore), checkClips, checkCurves, useMixCurves, projectFile + projectFileContent + findingsFile (the `.mawimbi` file, with what the analysis found), useSaveProjectFile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `workstation/`    | ProjectPage, Workstation layout, Toolbar/FloatingToolbar, Mixer, Channel, bottom sheets (Mixer/Toolbar/Lyrics/Part/Recording; the agent's is in `agent/`), PartBottomSheet (the panels Edit and Effects, one at a time), useNoteEditing + useAudition (the edit sheet: selection, edits, playing them), usePartPlayback (Play and the loop with a part selected), useTrackArranging and useSongEditing (phrases and sections, and all tracks at once), usePartChanges + partChanges + editModes (what a button in Edit chooses and a drag or the one slider then changes; spec 016), EditActions + ModeSlider (the buttons and that slider), clipboard (what Copy keeps for Paste), MovedByHand, PartDrawer + DrawerSlider (what the drawers Edit and Effects share), CountIn, workstationEffects (workflows)                                                                                                                                                                                                                                              |
| `home/`           | HomePage, ProjectList, StorageUsage, useOpenProjectFile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `settings/`       | SettingsPage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

`server/` holds what runs outside the browser: `agentHandler.ts` (a web-standard request handler that holds the key and calls Claude), `agentRequest.ts` (model, effort and tool, shared with the evaluation), `agentInstructions.ts` and `identity.ts` (asks Netlify Identity whether the sender is invited). `netlify/functions/agent.ts` puts them on the live site. In development Vite serves the handler with a stand-in for Identity (`agentDevServer.ts`): "Sign in with Google" lets everybody in there. The key is `MAWIMBI_CLAUDE_KEY`, in the environment, in `.env.local` or in Netlify. Tests use a scripted answer and need none. After a deploy, or a change to Identity: `node scripts/check-agent-live.mjs`.

When adding a feature, create a new directory under `features/`, add it to `FEATURE_LAYERS` in `eslint.config.js`, and co-locate everything. Cross-feature imports use relative paths (`../../playback/PlaybackService`).

### Design Principles

What the app rests on:

- **Every edit is a checked command, whoever makes it.** The screen and the agent change a project through `edit(commands)`, by the same functions and the same rules. There is no second way for either of them.
- **The recording never changes.** An edit is a plain function from clips to clips. Sound at another pitch or length is rendered from the original.
- **What is heard live and what is exported come from the same code** (`playClips`, `EffectsChain`'s maps). Where a track is built twice (`MixerService` and `renderMix`), a change to one belongs in the other. The same goes for `MixBus`, which `renderMix` rebuilds in `addMixEffects`.
- **Analysis is in the recording's own time,** and laid out by the clips afterwards (`arrange/`).
- **Features depend on each other in one direction.** The layers are listed in `eslint.config.js` (`FEATURE_LAYERS`), and lint enforces them: shared code, then sound, analysis and storage, then notes, arranging and selection, then the project and its export, then timeline, picture and agent, then the pages with the workstation. A feature may use its own layer and those below. If something is needed from above, move what both need down, or pass it in. Do not add an exception. Tests are free to combine features.
- **A fallback says that it was taken,** in the console, and to the user where it changes what they can do.

What the interface rests on (the owner, 2026-12-29):

- **The same kind of element looks, behaves and is placed the same everywhere.** It is one shared component, configured in one place: `BottomSheet` for panels, `ui/button` for buttons, `ui/slider` for sliders, `ui/choice` for one of a few, `ui/sonner` for messages, `layout/BackButton` for the way back. If one place needs something different, change it for all or leave it.
- **One thing has one name and one icon,** and an icon means one thing. A button that opens a panel has the panel's title. What is switched on says so by `aria-pressed`, which `ui/button` fills, not by another name. Only the first word of a label has a capital letter. A message of one sentence has no full stop.
- **There is room around everything** (2026-12-30). The distances are in `index.css`: `--margin` to the edge of the screen, `--gap` between things that belong together, `--gap-wide` between those that do not. What a finger touches is at least 44 px high, also the row of a slider.
- **Nothing to touch is under the swipe bar of the system.** What is fixed to the bottom stays `--screen-bottom` above it and continues its colour down to the edge. Move it up with `bottom`, not with a padding, which a fixed height swallows without a sign.
- **Interactive elements are native HTML or from a library, whenever reasonably practical.** They sit behind our own wrapper in `shared/ui/`, so that the base can be replaced.

How colour is used, so that both themes can be read (the owner asked for these rules on 2026-12-30; why: `kb/decisions.md`):

- **Design and check every change in both themes.** `e2e/themes.spec.ts` measures the contrast on every page and panel: 4.5 for text, 3 for icons and for what is filled in a slider, 1.4 for the part that is not. A new page, panel or state gets a line there.
- **Take colours from the variables in `index.css`,** which has one set for each theme. No fixed colour in a component. What lies on the picture takes the `--picture` variables. Something new gets its variable in both sets.
- **The picture is the same in both themes** (the owner, 2026-12-30). The renderer works it out once, as light, and only the last lines of its shader turn that into ink on paper. Never ask for the theme anywhere before that. What does differ is in `stringmode/stagePalette.ts`. A test compares the two pictures.
- **From back to front:** the page (`--background`), panels, menus and dialogs (`--surface`, `--popover`: white, or nearly black), and on them what can be pressed (`--secondary`) or is a row (`--row`). Each has to be told from the one behind it.
- **The empty part of a slider or meter is `--rail`,** never `--muted`.
- **Red has two variables.** `--destructive` is a ground for white text, `--error` is for red text and icons. One red cannot do both in both themes. `--warning` is for yellow text.
- **On a track's colour, black or white is chosen by that colour** (`inkOn` in `shared/ink.ts`), never by the theme or the volume alone. Tracks are bright yellow as well as deep blue.
- **Text in a track's colour needs a ground of its own:** near-black or white, whichever `inkOn` says, with a border in the same colour, as the current word of the lyrics has. Without text, as a dot or a filled row, the colour stands alone.
- **White on white is lifted by `--lift`,** a shadow that the dark theme does not need.
- **What lies over anything, such as the count-in, brings its own ground.**
- **`dark:` in Tailwind means the theme of the app** (`@custom-variant` in `index.css`), not that of the phone. Prefer a variable.
- **The theme is set before the first paint,** in `index.html`, by the same rule as in `useTheme.tsx`. Change both.

What keeps editing fast (2026-12-30, after panels that took seconds). Read `kb/performance.md` before you work on speed, or write a loop over the clips, notes or tracks of a song:

- **Every action has a budget on a song that was edited a lot:** 50 ms for a step of a drag, 200 ms for a tap, with the CPU slowed six times. Most miss it today. Until they do not, no change may make them slower. `e2e/edit-budget.spec.ts` holds the limits: lower them, never raise them.
- **No loop over all notes inside a loop over all clips.** Sort once, then search (`shared/findOverlaps.ts`). A new function in `arrange/` that takes clips or notes gets a line in its `growth.test.ts`.
- **Store the intention, not its result.** An edit that makes more clips than the user would count needs another form.
- **What is worked out from a recording is kept with it, in one place** (as `getEvents` does), not worked out in each hook.
- **An edit redoes only what it changed.**
- **A limit on a number of things is measured for everything that reads them,** not only for the sound.

How state is kept:

- **Signal ownership.** Every signal has exactly one owning service or module. Only the owner writes to it. Signals are private (one exception: `TrackService.getSignals()` hands out the writable per-track signals, which `useChannelControls` and `useEffectControls` write for live feedback, and `useTrackControlsSync` after undo/redo); consumers use one of two channels:
  - **Plain getters** (`service.playbackState`, `getPixelsPerSecond()`) — snapshot read, no subscription. For tests, workflows, event handlers.
  - **`signals` accessor** (`service.signals.playbackState`) — exposes a `ReadonlySignal` for reactive consumers. Only used inside bridge hooks that call `useSignals()`.
- **Services as state machines.** Services define their own state, transitions, and guards, and silently reject invalid transitions. Callers use service functions (`play()`, `arm()`), never direct state manipulation.
- **Where state belongs.** What should be saved or undone belongs in the project. What is live belongs in a signal (decided by the owner, 2026-12-28).
  - _The project_ changes only through its reducer (`ProjectHistory`). An immutable record is what makes undo, saving and the agent's edits work.
  - _A signal_ belongs to the service or module that owns the state: playback, recording, the position, the zoom, the selection, a job's progress. It re-renders only the components that read it. That helps only if few and small ones read what changes often: for something derived from the position, use `usePlaybackPosition`, which re-renders only when the result changes.
  - _State of one part of the screen only,_ such as which sheet is open, is neither. It is `useState` there.
  - _Three plain stores_ are read with `useSyncExternalStore` instead of signals: `ProjectHistory`, `TrackAnalysisCache` and `AgentChat`. Each change there has to be a new object. They work, so leave them, but use a signal for anything new.
  - **Volume, mute, solo and effects are in two places on purpose:** in a signal of `TrackService`, which the sound follows while one drags, and in the project once one lets go. The project is the truth. After undo, `useTrackControlsSync` writes it back to the signal. The effects of the whole mix are such a pair as well, but only `TrackService` writes their signal (`setMixEffects`), and `useMixEffectsSync` brings them back. Do not add another pair without need.
- **Bridge hooks translate signals to React.** Each signal owner has a co-located `use*` hook that calls `useSignals()`, reads `service.signals.*`, and returns plain values plus action callbacks. Components never import signals directly.
- **Workflows coordinate, services don't.** When a user action spans multiple services, a workflow hook (`useMicrophone`, `useCountIn` in `workstation/workstationEffects.ts`) calls the services in sequence. Prefer a direct call in a workflow over a reactive chain (signal → effect → service → effect) when the trigger is already known.
- **Encapsulation.** Raw writable signals, repositories (`AudioSourceRepository` in TrackService, `AudioChannelRepository` in MixerService), and helpers stay private to their service. Never read `.value` on a signal obtained outside a bridge hook.

### Services

**PlaybackService** (`features/playback/`) — Playback state machine: `stopped → playing ⇄ paused → stopped`. Signals: `playbackState`, `transportTime`, `totalTime`, `isPlaying`. API: `play()`, `pause()`, `stop()`, `togglePlayback()`, `rewind()`, `seekTo()`, `setLoop()`. Auto-rewinds when playing from the end of the timeline. `pause()` puts the position back to what was heard last, because the transport runs ahead of the speaker.

**RecordingService** (`features/recording/`) — Recording state machine: `idle → armed → recording → idle`. Signals: `recordingState`, `isCountingIn`, `isRecording`, `isMonitoring`, `monitorVolume`. Encapsulates `MicrophoneService` (Tone.UserMedia wrapper) and `WorkletRecorder` (AudioWorklet PCM capture; falls back to `Tone.Recorder`, with a console warning, if worklet init fails). API: `arm()`, `disarm()`, `toggleArm()`, `startRecording()`, `stopRecording()`, `startCountIn()`, `stopCountIn()`, `isTransportLocked()`, `prepareMicrophone()`, `closeMicrophone()`, `getLoudness()`, `getMicrophoneSource()`, `enableMonitoring()`, `disableMonitoring()`, `setMonitorVolume()`, `startOverdubRecording()`, `stopOverdubRecording()`, `discardRecording()`, `createMagnitudeSource()`. The `armed` state models the GarageBand workflow: arm, position, then play to record.

**TrackService** (`features/tracks/`) — Track creation/restoration, per-track `volume`/`mute`/`solo` signals (auto-synced to mixer channels via internal effects), computed `mutedTracks`. Encapsulates `MixerService` (`TrackPlayer` → `EffectsChain` → `Tone.Channel` → `SpaceSend` per track, `PartSends` beside it for clips with effects, one `SharedSpace`, and one `MixBus` that all of it goes through). A track that mute or solo silences stops after a second (`AudioChannel.rest`), so its effect nodes come and go. Loudness normalization on upload. `focusSignals.ts` (same directory) owns focused track IDs.

**AudioService** (`features/audio/`) — Singleton that bootstraps the Tone.js context and creates PlaybackService, RecordingService, TrackService, InstrumentClassificationService, TranscriptionService, AnalysisWorkerClient and TrackAnalysisCache. `AudioService.startAudio()` is invoked once by the `AudioStartup` component on mount; it waits for a user gesture to start the AudioContext. Don't call it elsewhere.

Audio flow: upload → `TrackService.createTrack()` (decodes the `AudioBuffer`) → `Tone.Transport` controls playback.

### State Management

- **Project state** (`features/project/projectPageReducer.ts`): track list and metadata. `ProjectHistory` holds the open project and its undo steps. User edits go through `edit(commands)` (`useProjectEdit`), which checks them, applies all or none, and makes them one undo step. Edits with the same `requestId` join into one step while it is the latest. What the app reports itself (a new track, an instrument that it found, a tempo) goes through `dispatch` (`useProjectDispatch`); of these only a new track can be undone. A new edit needs a rule in `checkEdit.ts` and a reverse in `reverseProjectAction`. Persistence lives in `projectPageEffects.ts` (`useLoadProject`, `useAutoSave`, `useRestoreAudio`, `useUploadFile`) backed by `ProjectStorageService` (IndexedDB via `idb`).
- **Workstation UI state**: active bottom sheet (mixer/lyrics/effects/edit/recording/agent) and `isRecording` are local `useState` in `Workstation.tsx`. Zoom (`pixelsPerSecond`) is a signal in `timeline/zoomSignals.ts`, clamped to 50–800 px/s.
- **Playback/recording/track state**: owned by the services above.

### Routing

React Router 7 (library mode) in `src/App.tsx`: Home (`/`), Project (`/project/:id`), Settings (`/settings`), and a 404 catch-all.

## Non-Obvious Patterns

These concern several features. Traps of one feature are in a `CLAUDE.md` in its directory: `analysis/`, `classification/`, `export/`, `project/`, `recording/`, `rhythm/`, `storage/`, `stringmode/`, `timeline/`, `tracks/`, `transcription/`, `workstation/`. Claude Code loads that file when it opens a file there with its own tools, so if you work through the shell, read it yourself before you change anything in the directory. A new trap goes into the narrowest file that everybody who needs it will read.

### Intentional dependency omissions in hooks

Several `useEffect`/`useCallback` deps arrays intentionally omit stable refs (services, `dispatch`) with `eslint-disable-next-line react-hooks/exhaustive-deps` comments. Don't "fix" these — adding the deps causes spurious re-runs.

### Tone.js context is not the native AudioContext

`Tone.getContext().rawContext` returns a **wrapper**, not the native `AudioContext`, and connecting wrapper-created nodes to native nodes throws a "value with the given key could not be found" registry error (why: `kb/domain.md`, "Audio engine"). Code that needs native nodes (`WorkletRecorder`/`RecordingProcessor` and the live analysis tap, `magnitudeSource`) extracts the real native context via the wrapper's private `_nativeContext` field and creates **all** nodes in the chain on it. If `_nativeContext` is unavailable, fall back to `rawContext` directly. See `AudioService`, and `RecordingService.initializeWorkletRecorder()` for the established pattern.

### `Tone.Transport`/`Tone.getContext()`'s static exports go stale after `Tone.setContext()` — resolve fresh, don't hold onto them

A static Tone.js export binds to whatever context was active at _import_ time; calling `Tone.setContext()` later doesn't move it. `Tone.Transport` kept driving the old context's transport after a context switch — timeline scrolled with no sound (#133) — and symmetrically, any node created _before_ `setContext()` lands on the original default context, which `Transport.start()` on the new context never resumes (the recorder captured silence, #134). Always call `Tone.getTransport()`/`Tone.getContext()` rather than the static exports; `AudioService` resolves both once at construction (since #135) and every service reads its own cached field instead of re-deriving them later.

### `decodeAudioData` detaches the `ArrayBuffer` it's given

Calling it consumes the buffer — persisting that same reference afterward silently writes empty bytes. Uploads once appeared to save to IndexedDB but restored as nothing (#260). Clone the buffer (`.slice(0)`) before decoding whenever the raw bytes are also stored elsewhere.

### A track is a list of clips, and only `getClips(track)` says what plays when

A clip is a piece of the recording at a place in the song (spec 013). Without `Track.clips`, the track is its whole recording at `startTime`. Do not read `startTime` to place sound. `playClips` plays the clips, live (`TrackPlayer`) and in the export (`renderMix`), so anything about how clips sound belongs there and nowhere else. A new field of a clip goes into `Clip`, `checkClips` and `pickClip`. A fade is not a matter of clips: it is a ramp in `Track.curves` or `mixCurves` (spec 015), and an edit that moves clips in time has to move those too (`arrange/curves.ts`). If an older Mawimbi would play it wrongly, the project file needs a new version.

`length` is that of the recording. With `stretch`, a clip lasts longer or shorter in the song, so take its end from `getClipEnd` and turn times with `getPlacement` and `toSongTime`. `start - offset` alone is wrong for such a clip.

### What the analysis finds is in seconds of the recording, not of the song

Percepts, notes, onsets, beats and lyrics are stored for the whole recording and never change with an edit. Before they reach the screen, or a seek, they have to go through `features/arrange/` with the clips (`useClips(track)`, which keeps its array until they change). One moment of a recording can be heard twice or not at all, so adding an offset is not enough. Test data has to fit together as well: percepts that are longer than the track's `duration` are cut off there.

### `transportTime` is not a clock

The `transportTime` signal is written by the scrubber animation loop, which only runs while `playbackState === 'playing'` — it does not advance otherwise. At least four bugs came from trusting it outside playback (#130, #153, #211, #217). Code that needs the real position (recording elapsed time, workflows) must call `playback.getEngineTime()`; this is also why count-in always starts playback even with zero lead-in.

### `transport.seconds` can read just below zero

Tone adds up fractions, so at the beginning of the timeline, after a stop, it now and then reads -8.9e-16. A player refuses a start time below zero, and a take that began there was thrown away with only "Recording failed" to show for it. Take a position from `playback.getEngineTime()`, which never goes below zero, or clamp it as `RecordingService` does.

### React Compiler must stay disabled

`babel-plugin-react-compiler` sits in devDependencies but is deliberately not wired into `vite.config.ts` — enabling it breaks `@preact/signals-react` reactivity (why: `kb/decisions.md`, 2026-02-22). Signal reactivity comes from `useSignals()` in bridge hooks instead; don't wire it in as a "modernization".

### Workers loading TF.js need the window polyfill first

`src/shared/workerWindowPolyfill.ts` aliases `globalThis.window = self` and must stay the **first** import in any worker that loads `@spotify/basic-pitch` (see `analysis.worker.ts`) — TensorFlow.js references `window` in its setTimeout mechanism and throws `window is not defined` in worker scope otherwise (PR #394).

### Global shortcuts must leave text fields alone

`useKeypress` listens for `keyup` on the window, so without its check for `input` and `textarea`, a space typed in the agent's field started playback. Any new global key listener needs the same check.

### A background job's completion callback must check the entity still exists before writing back

A `.then()`/`.catch()` callback of a long-running background operation still runs after the user has deleted the track it was working on. If it writes to IndexedDB then, it leaves a row that nothing ever deletes. Both places that save such results check first: `useTrackAnalysis` (`isDeleted()`: the cache entry is gone, mawimbi#540) and `TranscriptionService` (the job of a removed track is aborted, #580). Any new job needs the same check, right before the write.

### A cached Transferable payload must be cloned before every `postMessage` transfer, or the cache corrupts itself after the first send

`postMessage(msg, transferables)` detaches `transferables`' underlying `ArrayBuffer`s from the sender once sent — the arrays become zero-length. Caching an expensive-to-compute payload (e.g. a serialized CQT kernel, about 1M trig calls, as the app once did) and reusing the same arrays as the transfer list on a second call empties the cache entry itself, not just what was sent. Clone (`.slice()`) the cached arrays into fresh buffers on each send and transfer the clones, leaving the cache's own copy intact (#542).

### A recording is copied for a worker only when the worker is free

A copy is 85 MB for four minutes of stereo, and a worker holds every message that it has not come to yet. A project that opens with eight tracks asks for all of them at once. `AnalysisWorkerClient`, `InstrumentClassificationService` and `TranscriptionService` therefore make the copy inside a `JobQueue` (`src/shared/`), and what waits there holds only the `AudioBuffer`. The queue also keeps ONNX from being asked twice at once, which fails with "Session already started". `node scripts/measure-memory.mjs` (after a build) shows the difference.

### An audio worklet must be imported with `?worker&url`

`new URL('./X.ts', import.meta.url)` works in development, where Vite serves transpiled code, but `audioWorklet.addModule()` is not a pattern the bundler knows: a production build ships the file as raw TypeScript, which no browser loads. The fallbacks hid it, so both the recorder and the live analysis were broken on the deployed site only. Write `import url from './X?worker&url'`. `node scripts/check-worklets.mjs` checks the build output, also in CI, and `node scripts/check-pitch-build.mjs` plays a shifted track in it, because the pitch library runs in a worker that stands in for a worklet. The same goes for any fallback: it must say in the console that it was taken.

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

**On-device debugging:** for ML/audio behavior that only reproduces on the deployed site or a phone (no devtools), use the in-app LogOverlay (`shared/log/`) — it intercepts `console.*` (including worker logs forwarded via a `log` message type) and displays them in an overlay opened from the project header's overflow menu (#278, #279). Taps and drags that took too long are listed there by name (`slowResponses.ts`).

jsdom can't verify real CSS: no paint/stacking order, no pseudo-element computed styles (`getComputedStyle(el, '::before')` returns nothing meaningful), no actual layout. A unit test asserting on inline `style.*` objects only proves a value was computed, not that it renders correctly. Visual/stacking/pseudo-element behavior needs a Playwright e2e assertion instead — e.g. `page.evaluate(() => getComputedStyle(el, '::before').zIndex)`.

### E2E Tests

Playwright e2e tests live in `e2e/`; visual regression snapshots in `e2e/__screenshots__/`.

- **Always import `test`/`expect` from `e2e/fixtures.ts`**, never from `@playwright/test` directly — the fixture blocks model downloads (classification fires on every track creation, so an unblocked upload test pulls ~50MB from essentia.upf.edu, and a vocal track 77 MB from huggingface.co) (#367, #368). `uploadAudioFile` also lives there.
- **No blind waits**: use DOM polling / `expect(...).toPass()` instead of `waitForTimeout` (#367, #386).
- **Opening the right view:** a project opens in String mode, so wait for tracks with `expectTracks` (`e2e/helpers/stringMode.ts`).
- **Glob patterns in `page.route`:** `*` does not cross a `/`. `**/models/*.onnx` never matched the nested model paths, so the block did nothing; use `**/models/**/*.onnx`.
- **Reading the String mode canvas:** use `pictureAt`/`readPicture`, not a page screenshot, and assert `expectNotEmpty` before anything else.
- **Reduced motion**: `test.use({ reducedMotion: 'reduce' })` is not honored by the built-in `page` fixture in this environment — use `page.emulateMedia()` (PR #457).
- **Pin `Math.random`** in an init script before any visual/color assertion — track colors are randomized across the full palette by design (#21, #36; pattern established in PR #88).
- **Keep `@playwright/test` pinned (`~1.63.0`) to the remote environment's cached Chromium** (revision 1243 under `/opt/pw-browsers`) — the version must match the cached browser revision, so don't accept a bump (Dependabot or otherwise) without first checking which revision the new version expects (incident evidence: `kb/environment.md`).
- **Safari's engine:** tests with `@webkit` in their title also run in WebKit (`playwright.webkit.config.ts`, a CI job of its own). Tag a test when Safari could fail it differently: sound, storage, WebGL, workers, layout. A tagged test must do without CDP, launch flags, `permissions` and snapshots. For a microphone, use `installFakeMicStream`. WebKit is not in the remote environment: how to install it is in `kb/environment.md`, what it cannot show in `kb/verification.md`.

After implementation changes that affect the UI:

1. Run the e2e tests: `npx playwright test e2e/`
2. If a visual regression test fails because the UI intentionally changed, update the snapshot: `npx playwright test e2e/visual.spec.ts -g "<test name>" --update-snapshots`
3. Commit the updated snapshot(s) alongside your code changes

When all e2e tests fail from one point on, search the log for `[WebServer]` first. Do not edit `src/` while they run: the development server reloads the page in the middle of a test. Restart a server that has seen edits before running specs that import modules of `src/` (`setZoom`, `readSelection`): they can get a second copy of an edited module, with signals that the app does not read. The remote environment's default Node is older than `.nvmrc`'s, so if something behaves differently here than in CI, run it on Node 26 first.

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
