# 011 — Editing foundation: edit commands, pitch, export, safe storage

**Status:** Draft
**Date:** 2026-12-26
**Issues:** (filled by /spec-to-issues, after the owner has approved this spec)

## Summary

Phase 1 of the roadmap (`ROADMAP.md`, PR #626). It lets the screen, and in phase 2 the agent, edit a project through one checked set of commands, and lets several edits count as one undo step. It adds the first edit that is new to users, pitch shift, and the first way to get a song out of the app, a WAV file. It also makes the app say truthfully whether a project is stored, and ask the browser to keep it.

There is no agent in this phase.

**Phase 1 is done when** one end-to-end test, without touching a control, adds echo and shifts pitch in one step, exports a file that matches what plays, and undoes both edits with one undo (`ROADMAP.md`).

## Grounding

**Knowledge base**

- `kb/product.md`: ease before depth; phones are a first-class target; local-first, and a server needs the owner's approval.
- `kb/decisions.md`: undo records reverse actions computed before the change (2026-02-22); one gesture is one undo step, and undo sync compares with the last value it saw, not with the live signal (2026-07-21); `signalsmith-stretch` is the pitch library (2026-07-24); a changed storage format needs a decision (2026-12-26).
- `kb/domain.md`: 24 CQT bins per octave, so _n_ semitones are exactly 2*n* bins; note times are relative to the track's own audio; loudness normalization sits inside the channel.
- `kb/verification.md`: mock the shape of the real library; a fallback hides a broken main path; after undo and redo, reload.

**Issues and pull requests**

- #561 (spec 007, milestone 5) is the prior plan for pitch shift. This spec takes it over and changes four points, see decision 4. #562 (time stretch) stays for roadmap phase 4.
- #625 is open and changes the same code: it unloads a project's tracks on closing, disposes players, and saves at once. **It must be merged before milestone 2.** Its helper `e2e/helpers/soundOutput.ts` is also what the export is compared with.
- #525 and #526 (punch-in) are untouched. The roadmap assumes that they wait for clips.
- No issue or spec covers a mixdown.

**Code read for this spec**

- `features/project/`: `projectPageReducer.ts`, `projectPageEffects.ts`, `ProjectStorageService.ts`; `shared/hooks/useUndoReducer.ts`
- `features/tracks/`: `TrackService`, `MixerService`, `EffectsChain`, `renderTrackOffline`
- `features/analysis/useTrackAnalysis.ts`, `features/workstation/` controls and effects drawer

**Measured for this spec** (2026-12-26, scratch tests in Chromium and Vitest, not committed)

| Finding                                                                                                        | Evidence                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Every stereo file plays in mono.**                                                                           | `Tone.Channel` defaults to one channel. A tone on the left side only comes out equally on both sides. With `channelCount: 2` it stays left. All four effects and the pitch library keep the sides apart. |
| **Undoing the first volume change can make a track louder than before.**                                       | Undo returns to 100, not to the level that loudness normalization had set, because the track record has no volume until the user moves the fader.                                                        |
| **Undoing and redoing an upload changes its colour and loses its instrument.**                                 | Redo runs the upload action again instead of bringing the same track back.                                                                                                                               |
| **Undoing a deletion puts the track last.**                                                                    | Two tracks a, b: delete a, undo, and the order is b, a. No screen control deletes a track today, but grouped undo and the agent need it right.                                                           |
| **The pitch library softens a sound that starts at time zero.**                                                | The first 30 ms or so fade in. With 0.2 s of silence in front, cut off again afterwards, the attack is intact.                                                                                           |
| **Its timing holds.**                                                                                          | Clicks stay within 5 ms at −12, −2, 0, +3 and +12 semitones.                                                                                                                                             |
| **Its tuning is within 8 cents for tones at 440 Hz and 1 kHz,** and up to 20 cents off for a pure 110 Hz tone. | Phase measured over 2 s. Whether bass sounds right is for human QA.                                                                                                                                      |
| **It works in a production build.**                                                                            | Built with Vite, served from `dist`, audio came out. Worklets that worked only in development shipped once before.                                                                                       |
| **Cost here:** 30 s of stereo takes 1.1 s to shift, and 2.7 s to render through all four effects.              | About 7 s for a three-minute track. Phones are not measured.                                                                                                                                             |

From the code: `useUploadFile` and `useMicrophone` do not wait for `saveAudioData`, so an upload or a recording that does not fit in storage still reports success and is gone after a reload.

**How browsers treat stored data** ([MDN](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [WebKit](https://webkit.org/?p=14403)): by default a browser may delete a site's data, always all of it at once. Safari does so after seven days of browser use without a visit, when cross-site tracking prevention is on. `navigator.storage.persist()` asks for an exception. Firefox shows a question. Chrome and Safari decide silently, and one thing that Safari looks at is whether the site was opened from the Home Screen. Headless Chromium says no.

## Goals

**Editing**

1. **One checked set of commands.** Volume, mute and solo, effects, echo sync, pitch, track order, project name and track deletion go through one function, `edit(commands)`. A command that makes no sense changes nothing and comes back with a reason.
2. **All or nothing, one undo.** `edit` with several commands applies all or none. One undo reverses them all, one redo brings them back. An edit that changes nothing adds no undo step.
3. **Undo and redo restore exactly what was there:** volume, colour, instrument and position in the list.

**Pitch**

4. **Pitch from −12 to +12 semitones per track,** set in the effects drawer. Length, timing, attack, volume and effects stay. The current audio plays on until the new one is ready.
5. **The picture follows.** The ribbon moves by the same number of semitones. Echo sync and the tempo stay.
6. **Pitch survives** undo, redo, reload and a change of project.

**Sound out**

7. **Stereo files play in stereo,** at the loudness they have today.
8. **Export the mix as a WAV file.** It contains what plays: audible tracks with their volume, effects, pitch and start time, and the tail of the last echo or reverb. It never distorts because tracks add up.

**Storage**

9. **"Saved" means saved.** An upload or recording reports success only when its audio is stored. If it cannot be stored, the user is told, and can keep working and export.
10. **The browser is asked to keep the data,** and the home page says in plain words whether it agreed.

**Safety**

11. **Everything else works as before,** and projects saved today open unchanged.

## Non-goals

- **An agent, a chat, or tool definitions for a model.** Phase 2. The commands are plain data, so that phase can describe them to a model without changing them.
- **New screen controls for deleting a track or renaming a project.** The commands exist; nothing on the screen offers them today (`ProjectPageHeader.tsx` is not in use). That is a separate, small product decision.
- **Time stretch, clips, panning, single-track export, MP3.** Later phases.
- **A project file, accounts or cloud storage.** See open question 1.
- **Storing the pitched audio.** It is computed again on loading, as spec 007 decided.
- **Keeping the singer's vocal character (formants) when shifting.** The library can do it. Human QA decides first whether it is needed.

## Design

The council was held inline. The lenses were architect, adversary, simplicity, product and verification.

### 1. The existing project actions are the commands

> **Decision:** No second vocabulary. The tuples that the reducer already takes (`[SET_TRACK_EFFECT, {…}]`) are the commands. `checkEdit(state, command)` returns a reason to refuse, or nothing. Results of background work (`ADD_TRACK`, `SET_INSTRUMENT`, `SET_TRACK_TEMPO`) keep going through `dispatch` and are not commands.
> **Rationale:** They are plain data already, so they can be logged, tested and described to a model. A second format would need a translation that can drift.
> **Dissent:** _Product_ would rather have musical commands such as "add a bit of echo". That judgement is the agent's work, and phase 2 builds test requests for it. _Architect_ warns that `MOVE_TRACK` works with positions, which are easy to get wrong for a model. Phase 2 may add a command by track id if its tests show that.

| Command                                           | Refused when                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `SET_TRACK_VOLUME`, `SET_TRACK_EFFECT`            | not a finite number from 0 to 100, or an unknown effect                                      |
| `SET_TRACK_PITCH` (new): `{ trackId, semitones }` | not a whole number from −12 to 12                                                            |
| `SET_TRACK_ECHO_SYNC`                             | the track has no confident tempo, or an unknown note value. Turning it off is always allowed |
| `SET_TRACK_MUTE_SOLO`                             | not two booleans                                                                             |
| `MOVE_TRACK`                                      | a position outside the list                                                                  |
| `RENAME_PROJECT`                                  | empty after trimming, or over 100 characters                                                 |
| `DELETE_TRACK`                                    | nothing beyond the rule below                                                                |

Every command that names a track is refused when that track does not exist. Values are refused, not silently corrected, so that an agent learns what went wrong.

### 2. Undo history moves from a React reducer to a small store

> **Decision:** `ProjectHistory` in `features/project/` replaces `useUndoReducer`. One instance lives as long as the project page, and React reads it with `useSyncExternalStore`. It has `getState`, `edit(commands)`, `dispatch(action)`, `undo`, `redo` and `subscribe`. An undo step holds a list of commands and the reverse of each, computed one after the other, and is played back in reverse order.
> **Rationale:** `edit` must check against the current project and answer at once. State inside `useReducer` is only visible after the next render, so two edits in a row would be checked against an old project. It is also what makes edits possible without the screen.
> **Dissent:** _Simplicity_ would add a `BATCH` action to the existing reducer. That is less code but cannot answer the caller. _Adversary_ would store whole snapshots, which makes undo trivially exact. Rejected, because undo would then also throw away an instrument or tempo that was found in the meantime.

- **Exact undo and redo (goal 3).** When a step is undone, the store computes how to redo it from the state at that moment. Redoing an upload therefore brings back the same track, not a new one. A restored track returns to its old position. `ADD_TRACK` carries the starting volume, so the record is complete from the start and an agent can read it. A track saved without a volume gets it when its audio is loaded.
- **No empty steps.** A command whose reverse equals itself changes nothing and is left out. The result says whether anything changed.
- **Renaming becomes undoable.** `RENAME_PROJECT` has no reverse today.
- **The audio follows the project as it does for undo now,** through `useTrackControlsSync`. Sliders keep writing their live value while dragged and call `edit` once on release.
- **In development,** `window.__mawimbi.project` offers `getState`, `edit`, `undo`, `redo` and `exportMix` for tests. It does not exist in the deployed app.

One request to an agent may take several calls to `edit`. Joining those into one undo step is left to phase 2, because a step is already a list and can grow then.

### 3. Pitch is a render of the original, held only in memory

> **Decision:** The project stores `pitchSemitones` on the track. `renderPitch(buffer, semitones)` runs the library in an `OfflineAudioContext`, with 0.2 s of silence in front that is cut off afterwards. `TrackService` keeps the original and at most one pitched version per track, and swaps the player only. The effects chain and the channel stay.
> **Rationale:** Rendering offline is measured, exact in length, and testable. Replacing only the player means that volume, mute and effects cannot get lost, a bug class that rebuilding the channel has caused before (#212).
> **Dissent:** _Product_: the change is heard after seconds, not at once. Accepted by spec 007; the drawer shows that work is going on. _Adversary_: quick taps start several renders. Taps within 400 ms count once, a newer value makes an older render void, and a finished render is dropped if its track or project is gone.

- **Loading a project:** the page does not wait for pitch renders. A pitched track is silent until its render is done, with a loading message. Playing it in the wrong key beside the others would be worse.
- **If a render fails,** the user is told, and the track plays at its original pitch.
- **Loudness:** gain and fader position come from the original, so the fader does not jump.

### 4. What changes against issue #561

- **One pitched version in memory, not a cache of all.** Three minutes of stereo take about 70 MB, and phones are a first-class target. Returning to 0 is instant, and any other step renders again.
- **Stored melody stays that of the original.** Notes are shifted where they are drawn. Storing shifted notes would let stored notes and pitch drift apart.
- **The analysis key gains a pitch field only when pitch is not 0,** so nothing stored today is analysed again. No storage upgrade is needed, because the new field on the track is optional.
- **The action sets pitch alone.** Time stretch gets its own when it is built.

Percepts, which the ribbon is drawn from, are analysed from the pitched sound, and so is the preview while an effect is dragged. Melody, rhythm, instrument and lyrics keep using the original.

### 5. The pitch control

A stepper in the effects drawer: minus, the value (such as "+3"), plus, one semitone per tap. Tapping the value returns to 0. Its label is "Pitch".

The drawer clips what does not fit, and four rows fill its smallest height of 160 px. The effects drawer therefore gets a taller smallest height of its own (`BottomSheet` takes `snapPoints`), just enough for the fifth row.

### 6. Export renders what the user set, through the same parts

> **Decision:** `renderMix(tracks)` builds all audible tracks in one offline context at the sample rate of the app, with the same effect builder and the same volume calculation as playback. The file is 16-bit stereo WAV, named after the project. The menu entry is "Export mix", in the "More" menu.
> **Rationale:** Sharing the parts is what keeps export and playback alike. 16-bit WAV opens everywhere.
> **Dissent:** _Verification_: the reverb is made from random noise, so two renders never match sample by sample. Tests therefore compare levels per frequency. _Product_ expected MP3 for sharing. It needs an encoder, so it waits until someone asks.

- **What is audible** comes from the project (mute and solo), not from the live channels. The open effects drawer changes those: it lifts mutes and dims other tracks.
- **Length:** from 0 to the end of the last audible track, plus the tail. The tail is rendered up to a limit derived from the effects and cut where it falls below −60 dB.
- **Too loud:** if the sum exceeds full scale, the whole mix is turned down to fit, and the message says by how much. Playback clips in that case.
- **Waiting:** export waits for pitch renders, shows a loading message, and cannot be started twice or during a recording. With no audible track the entry is disabled.

### 7. Stereo

Channels are created with two channels, and stereo files are turned down by 3 dB. Without that, a stereo file whose sides are alike would become 3 dB louder than today, and louder than the same sound in mono. A file with different sides sounds wider; that is the point.

### 8. Storage

- **Upload and recording wait for the write** before they report success. If it fails, the track stays in the project for this session, and a message that does not disappear by itself says: "_name_ is not saved. Storage is full. Export your mix or delete a project." For other errors it says that storing failed.
- **The app asks once per session,** after the first upload or recording has been stored, never on page load. Firefox shows a question, and that is the moment when it makes sense.
- **The home page** adds one line under the storage bar. Agreed: "Your browser keeps these projects." Otherwise: "Your browser may delete these projects if you don't visit for a while." On an iPhone or iPad it adds that opening Mawimbi from the Home Screen helps.

This lowers the risk but does not remove it. Only a copy outside the browser does (open question 1).

## Verification design

| Goal  | Verification                                                                                                                                                                                                                                       | Level               | Artifact                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------- |
| 1     | Every command: accepted at its limits, refused beyond them, for `NaN` and for an unknown track, with the state unchanged                                                                                                                           | unit                | `src/features/project/__tests__/checkEdit.test.ts`         |
| 2     | Three edits, one undo, the project is deeply equal to before; an invalid third edit changes nothing; two calls in a row see each other; no step for an unchanged value                                                                             | unit                | `src/features/project/__tests__/ProjectHistory.test.ts`    |
| 3     | Failing tests first for the volume, redo and order bugs. Then: random sequences of edits, undone and redone completely, give the same project                                                                                                      | unit                | same file                                                  |
| 3     | Quiet file, move the fader, undo: the fader and the measured output are back at the starting level                                                                                                                                                 | e2e                 | `e2e/edit-commands.spec.ts`                                |
| 4     | Real library: 440 Hz at −12, −2, +3, +12 lands within 10 cents of its target; clicks within 10 ms; same length; full level in the first 20 ms; left and right stay apart                                                                           | e2e, in the browser | `e2e/track-pitch.spec.ts`                                  |
| 4     | Tap the stepper while playing: the measured output moves from 440 Hz to 466 Hz with no silence over 50 ms, and volume and echo are unchanged. Quick taps: only the last value is heard. A failed render keeps the original                         | e2e + unit          | same file, `TrackService.test.ts`                          |
| 4     | All five rows lie inside the drawer at its smallest height on a 360 × 640 screen                                                                                                                                                                   | e2e invariant       | `e2e/effects-drawer.spec.ts`                               |
| 5     | The loudest CQT bin moves by 2 bins per semitone (±2), and the notes given to the ribbon by the same semitones; stored melody and tempo unchanged                                                                                                  | e2e + unit          | `e2e/track-pitch.spec.ts`, `useTrackAnalysis.test.ts`      |
| 6     | Undo, redo, then reload: the measured frequency is right each time; leaving during a render adds nothing to the next project                                                                                                                       | e2e                 | `e2e/track-pitch.spec.ts`                                  |
| 6, 11 | The analysis key of a track without pitch equals today's, written out as text; a project record without the new field loads                                                                                                                        | unit                | `EffectsChain.test.ts`, `projectPageEffects.test.ts`       |
| 7     | 440 Hz left and 660 Hz right come out on their own side, live and in the export; equal sides and mono keep today's level (±0.2 dB)                                                                                                                 | e2e                 | `e2e/stereo.spec.ts`                                       |
| 8     | Two tones with different volumes, one with a later start, a third one muted: the level of each frequency in the file equals the live output (±0.5 dB), the muted one is absent, the start is right to 10 ms. Repeated with the effects drawer open | e2e                 | `e2e/export-mix.spec.ts`                                   |
| 8     | WAV header and samples can be read back; the tail is kept and ends; an overloud mix peaks at full scale without clipping and reports its reduction                                                                                                 | unit + e2e          | `src/features/export/__tests__/`, `e2e/export-mix.spec.ts` |
| 9     | A failing audio write: no success message, a lasting warning, the track still plays and exports                                                                                                                                                    | unit + e2e          | `projectPageEffects.test.ts`, `e2e/storage.spec.ts`        |
| 10    | Not asked on load, asked once after the first stored upload, also when the function is missing or rejects; the home page shows each answer                                                                                                         | unit + e2e          | same files, `HomePage.test.tsx`                            |
| 11    | The whole suite                                                                                                                                                                                                                                    | unit + e2e          | `npm test`, `npm run test:e2e:list`                        |
| Phase | Echo and pitch in one `edit`, export matches the live output, one undo reverses both                                                                                                                                                               | e2e                 | `e2e/editing-foundation.spec.ts`                           |
| Build | The pitch library produces sound from the production build                                                                                                                                                                                         | script, in CI       | `scripts/check-pitch-build.mjs`                            |

**Human QA** (one checklist issue): pitch quality on real voice, guitar, bass and drums; feel of the stepper; export and saving to Files on iPhone and Android; what each browser answers to the storage request.

**Profiling** (one issue): time and memory for shifting a three-minute track and exporting eight tracks of four minutes on a phone. Close it if a shift takes under 15 s and nothing crashes. Results also decide whether exports need a progress bar.

**New infrastructure, milestone 1:**

- `measureSound.ts`, for buffers: level at a frequency, tuning in cents, onset times. The live output has `soundOutput.ts` from #625, which must learn to tell left from right.
- Fixtures: a stereo tone with different sides, a quiet tone, and one that starts loud at time zero.
- A helper that catches the exported download and decodes it.
- The library check of goal 4, kept as a test.

## Milestones

Each is one pull request. #625 comes first.

1. **Measuring tools and fixtures.**
2. **Edit commands and undo** (goals 1 to 3), with the three undo fixes and the test bridge.
3. **Honest saving** (goals 9 and 10). Independent of 2.
4. **Stereo** (goal 7). Independent of 2 and 3.
5. **Pitch** (goals 4 to 6). Needs 2.
6. **Export** (goal 8). Needs 4 and 5.
7. **Close-out:** the phase test, the QA and profiling issues, `kb/` and `ROADMAP.md` brought up to date.

At most two are built at the same time, as the roadmap proposal suggests: 3 or 4 can run beside 2.

**When this spec is approved:** file the issues, close #561 in favour of milestone 5, and note on #556 that time stretch moves to phase 4.

## Open questions

1. **Is local storage enough for now?** This spec assumes that projects stay in the browser until phase 4 brings a project file. On an iPhone they can disappear after seven days of browser use without a visit, unless Safari agrees to keep them. If that is too risky, the project file should move up into phase 2. Nothing in this spec would change. _The owner decides._
2. **Is the shifted sound good enough,** for bass above all? Human QA in milestone 7. If not, try the library's other settings before another library.
3. **Do exports need MP3 or a share button on phones?** Feedback after milestone 6.
