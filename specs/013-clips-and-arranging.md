# 013 — Clips and arranging: build a song from recorded parts

**Status:** Draft
**Date:** 2026-12-27
**Issues:** (filled by /spec-to-issues, after the owner's approval)

## Summary

Phase 3 of the roadmap (`ROADMAP.md`). Today a track is one recording at one place in the song. With this phase a recording can be cut, and its pieces moved, trimmed, repeated and faded, on the beat, without ever changing the recording itself. That works for one track or for the whole song at once, by hand or by asking the agent.

String mode shows less than a second of sound, so arranging needs another way to see time. It starts from the owner's idea: the full mix as a strip on top, the focused track below. Three prototypes are compared before it is built.

The phase also deals with memory. Eight tracks of four minutes need far more of it than their sound does, and most of the excess has a simple cause (see Measured).

**Phase 3 is done when** a verse and a chorus are built from one recording, by hand and by asking, and are the same after a reload (`ROADMAP.md`).

## Grounding

**Knowledge base and roadmap**

- `ROADMAP.md`: the scope; tracks and clips are handled as a whole, single notes are not edited; the strip and the focused track are the starting point, prototypes come first.
- `kb/product.md`: ease before depth; phones are a first-class target; an edit is judged in the whole mix; the picture shows what is heard, not what is coming; String mode is the only view, without a toggle; a project file opens in every later version.
- `kb/domain.md`: the transport is the only clock; note, beat and lyric times are relative to the recording; an offset that was passed along instead of applied got lost once (#212); without drums, the beat can be half a beat off.
- `kb/verification.md`: listen by measuring, against a second way to the same sound; after undo and redo, reload; an evaluation has to be shown to fail.
- **Spec 010, Guardrails:** the strip with the whole song shows only while scrubbing (owner's request, 2026-12-26). Tap to seek, a scrolling picture and a second view were rejected.

**Issues**

- #180 (memory of long projects) is taken over by milestone 1.
- #174, #175, #525 and #526 (punch-in and takes) stay for phase 4. A take will be another recording that a clip can point to, so #525's splicing of audio is no longer needed.
- #562 (time stretch) stays for phase 4. Clips therefore keep their own tempo.
- #646, #647 and #656 wait for the owner's phone. #647 decides how far the memory work has to go.

**Code read for this spec**

- **Playback:** `TrackPlayer` plays one buffer from one start time. `TrackPitch` exchanges that buffer for a shifted one of the same length.
- **Export:** `renderMix` plays each track's buffer from `startTime` in an offline context.
- **Commands:** `checkEdit`, `ProjectHistory` and the reducer. `checkEdit` sees only the project, and **the project does not know how long a recording is.**
- **What is known about a track** (percepts, notes, beats, lyrics) has times relative to its recording and is moved by `startTime` where it is used: `StringTrack`, `useBeats`, `LyricsBottomSheet`, and the effect preview.
- **`songLight`** (`stringmode/overview.ts`) draws a track over the whole song in String mode's look. It is what the strip is made of.
- **The agent** sees settings and tempo, no times. Request 38 of its evaluation, "Cut the first ten seconds", expects a no.

**Measured for this spec** (2026-12-27, scratch scripts in headless Chromium and Vitest, not committed)

| Finding | Evidence |
| --- | --- |
| **A recording that is cut and not moved can sound exactly as before, but not by itself.** | Noise with four cuts that do not fall on whole samples: the error is only 13 dB below the signal. With 200 cuts on whole samples, 16 (44.1 kHz) and 19 (48 kHz) samples were still wrong, by rounding. With each piece asked to be a tenth to half a sample shorter: none |
| **`Tone.Player` gets fades wrong when playback starts inside one.** | Fade-in of 4 s, playback from 2 s: level 0.25 after one second instead of 0.75. It starts the fade anew |
| **Many clips cost nothing to start.** | 500 clips are scheduled in 9 ms. They share the recording's memory |
| **Beats are within 3 ms on a steady click,** and 8 beats within 4 ms of their true length. At the start of a click that speeds up, the first three are 64, 40 and 20 ms late. | `findBeats` on two fixtures |
| **Eight stereo tracks of four minutes: about 790 MB when a project is reopened, over 2,200 MB while they are analysed for the first time.** The sound itself is 646 MB (calculated). | Private memory of the page's process, at 44.1 kHz. The first opening was still rising when it was stopped after 100 s, so its peak is higher |

**The likeliest cause of the excess, from the code:** `AnalysisWorkerClient` copies the whole recording for every request at the moment of asking. The worker does one after the other, so the copies for all tracks wait side by side, and later once more for notes and for beats.

## Goals

**Clips**

1. **The recording never changes.** Whatever is cut can be brought back, in this session by undo and later by pulling the edge out again.
2. **A cut alone is not heard.** A track that is only split sounds exactly as before.
3. **No clicks** where pieces begin, end or meet.
4. **Everything follows the clips:** playback from any position, export, pitch and effects, the picture, the beat, the lyrics, the length of the song.
5. **Editing while playing** works without a gap.

**Arranging**

6. **Split, remove, move, trim, repeat and fade,** each one undo step.
7. **For one track or for the whole song.** An edit on one track leaves everything else in its place. An edit on the whole song makes the song shorter or longer.
8. **On the beat.** Where the beat is known, cuts and moves land on it, and a repeated part keeps the pulse.
9. **By hand, on a phone,** with nothing that only a gesture can do.

**Asking**

10. **The agent arranges through the same operations,** knows the playhead and what is selected, and is still undone with one tap. At least 90 % of the test requests pass, the old ones included.
11. **When it cannot know where a part is, it asks.** It does not hear the music.

**Keeping**

12. **An arrangement survives** reload, undo, redo and the project file.
13. **Projects and files saved today open unchanged.** A project without cuts still saves a file that today's version opens.

**Memory**

14. **Arranging costs no memory for sound,** however many clips there are.
15. **Opening a long project for the first time needs less than half the memory it needs today.**

**Safety**

16. **Everything else works as before.**

## Non-goals

- **Takes, punch-in, an audio library, a clip on another track.** Phase 4. All clips of a track come from its one recording.
- **Time stretch,** so a part from a faster song does not fit itself to a slower one. Phase 4.
- **Volume changes over time.** A fade belongs to the beginning or end of a clip and is no longer than the clip.
- **Bars and time signatures.** The app finds beats, not where a bar begins. When the user says "bar", the agent counts four beats and says so.
- **Finding the chorus by itself,** from sound or lyrics (open question 3).
- **A new timeline in place of String mode.** The time view exists only while the user arranges.
- **Named parts** such as "Verse 1", unless the owner picks prototype C.

## Design

The council was held inline, with the lenses architect, adversary, simplicity, product, performance and verification. Memory settled the one real conflict (decision 2), so the parallel form was not needed.

### 1. A track has a list of clips that point into its recording

> **Decision:** `Track.clips?: Clip[]`, where a clip is `{ id, start, offset, length, fadeIn?, fadeOut? }` in seconds: where it is in the song, where it begins in the recording, and how long it is. Clips are in order and never overlap. Without the field, the track is its whole recording at `startTime`, as today.
> **Rationale:** An optional field needs no storage upgrade, and a track that nobody cuts stays exactly what it is. Sound, notes, beats and lyrics stay stored once, by track.
> **Dissent:** _Architect_ would separate recordings from tracks in the storage now, since phase 4 needs several per track. Rejected for now: until then every recording would have exactly one track. Phase 4 can add an optional `recordingId` to the clip, with the track's own as default. _Adversary_: two ways to say the same (`startTime`, `clips`) invite bugs. So one function, `getClips(track)`, answers for both, and nothing else reads `startTime` for the position of sound.

- **The project learns how long a recording is.** `Track.duration` comes with `ADD_TRACK`. Tracks saved before get it when their sound is loaded, as they do for the volume. Without it, a cut could not be checked.
- **Limits:** a clip is at least 50 ms long, and a track has at most 500.
- **An empty list is allowed.** The track is then silent and stays.

### 2. Clips are scheduled, not rendered

> **Decision:** One function, `playClips(context, recording, clips, output, position, when)`, starts all clips from a position in the song, on any context. Live playback calls it when the transport starts, export calls it once. It takes over from `Tone.Player`, inside `TrackPlayer`.
> **Rationale:** All clips share one recording in memory. Playback and export cannot differ, because they are the same code. Fades are calculated for the position at which playback starts, which `Tone.Player` does not do.
> **Dissent:** _Simplicity_ prefers to write the arranged track into one new buffer: nothing after it would have to change, and joins would be right by construction. It costs a second copy of every arranged track, about 80 MB for four minutes, and a third with pitch. Memory is this phase's scarcest thing.

- **Whole samples.** Positions are rounded to samples, and each piece is asked to be a quarter of a sample shorter, which measured exact.
- **Where the recording simply runs on,** two clips are played as one. That makes goal 2 true by construction.
- **Every other edge** gets a crossfade of 10 ms, for which the ending clip plays on if the recording has more.
- **An edit while playing** starts the new set and fades the old one out within 20 ms, as `TrackPlayer` does today for pitch. Clips that did not change are not touched.
- **Pitch** exchanges the recording under the clips. **Effects** come after the clips, so an echo rings on into the pause after a cut, live and in the export.
- **Loudness gain and the fader** still come from the whole recording, so cutting never changes the level.

### 3. One command, and operations that are plain functions

> **Decision:** The history gets one new command, `SET_TRACK_CLIPS { trackId, clips }`, checked like all others. `remove`, `repeat`, `move` and the rest are pure functions in `features/arrange/` that turn lists of clips into lists of clips. Screen and agent both use them.
> **Rationale:** Undo is exact without any code per operation, as for `SET_TRACK_ORDER`. An edit to the whole song is one `edit` with a command per track, which is all or nothing already.
> **Dissent:** _Verification_: the history then no longer says what the user did, only the result. The list of changes under the agent's reply therefore describes the difference: "Guitar · cut, 3:00 → 2:44".

| Operation | On one track | On the whole song |
| --- | --- | --- |
| **Split** at a time | cuts there | cuts all tracks there |
| **Remove** a range | leaves silence | closes the gap, the song gets shorter |
| **Repeat** a range, n times or until a time | lays the copies after it, over what is there | inserts them, the rest moves back |
| **Move or copy** a range to a time | lays it there, over what is there | inserts it there; what was after it closes up |
| **Trim** a clip | moves its beginning or end, at most to the end of the recording or to its neighbour | — |
| **Fade** in or out | on the clip at the edge of the range | on every track |

> **Decision:** "One track: all else stays. Whole song: time is inserted or removed." There is no switch for it.
> **Rationale:** It is what each case needs. If removing guitar notes pulled the rest of the guitar forward, it would leave the beat of the band. If removing an intro left silence, nobody would want it.
> **Dissent:** _Adversary_: laying a copy over a later clip hides it. One undo brings it back, and trimming does later on.

**Repeating makes copies, not a "loop" object.** Each copy can be trimmed or removed like any clip, and there is nothing new to learn. The price: a change to a repeated part does not reach its copies. One would undo, change, and repeat again.

**Muted tracks are part of the whole song.** Otherwise they would be in the wrong place when they come back.

### 4. The beat is that of the song as it is arranged

> **Decision:** The beats of the leading track (`selectBeatTrack`) go through its clips and so move with them. Where it is silent, they go on at the last interval. Edges snap to the nearest beat. A moved clip keeps its place within the beat: what sat a little ahead of a beat sits as much ahead of the new one.
> **Rationale:** People do not play to a fixed grid, and a grid from one BPM number would drift away from the recording within a verse. Keeping the place within the beat works for a guitar whose own beat nobody knows.
> **Dissent:** _Adversary_: moving the drums moves the grid they snap to. While a clip is being moved, the grid is therefore made without it. _Product_: when the beat is half a beat off (`kb/domain.md`), every cut is too. So snapping is a switch in the drawer, "On the beat".

- **Cuts land 10 ms ahead of the beat.** The crossfade is then over when the attack comes, and beats that are found up to 3 ms late do not cut into it. Both ends shift alike, so lengths stay.
- **Without a known beat,** edges snap to the playhead and to edges of other clips.

### 5. What is known about a recording is rearranged, not analysed again

> **Decision:** Percepts, notes, beats and lyrics stay stored for the whole recording. Pure functions (`arrangePercepts`, `arrangeTimes`) lay them out by the clips before they reach the picture, the beat and the lyrics.
> **Rationale:** The picture follows a cut at once, without an analysis, and nothing stored today becomes outdated.
> **Dissent:** _Product_: effects sound past the end of a clip, but the ribbon ends with it, and the picture is meant to show what is heard. Analysing the arranged sound again after each edit would take seconds per cut. Human QA decides whether it is missed (open question 2).

One frame of the picture is 25 ms, so an edge can be drawn that much off. The sound is exact.

### 6. The arrange drawer, from prototypes

A new button in the toolbar opens the drawer "Arrange". While it is open, the picture makes room for a view of time. Closing it brings String mode back as it was, so this is no second view to switch to.

**This needs the owner's yes, as it bends an earlier wish:** the strip with the whole song was to be seen only while scrubbing. Here it stays as long as the drawer is open.

Milestone 2 is a page with three working prototypes at phone size, with the same song and the same three tasks: shorten the intro, repeat the chorus, take the guitar out of the second verse.

| | Idea | Speaks for it | Speaks against it |
| --- | --- | --- | --- |
| **A. Strip and focus** (recommended) | The full mix as a strip on top, the focused track large below, its clips edited there. With the strip itself in focus, edits are for the whole song | The owner's idea; large enough for a finger; "one track or the whole song" is what one is looking at | One track at a time |
| **B. All tracks** | Every track as a thin strip, one above the other, over the same time | Shows how the tracks fit together; known from other apps | Eight tracks leave each about 40 px on a phone; closest to the professional look that Mawimbi avoids |
| **C. Parts** | The song as a row of parts that are tapped, repeated and put in order | Easiest of all for verse and chorus | Single tracks need another way; someone has to mark the parts first |

**Common to all three:**

- **Drawn in String mode's look** with `songLight`: height is pitch, thickness is loudness, hue is the track. No waveforms.
- **Buttons act on what is selected:** Split, Remove, Repeat, Fade, and one beat earlier or later. Dragging a clip or its edge does the same faster.
- **A selection is a range of time,** on the focused track or on the song. It stays when the drawer closes, so that one can ask the agent about "this part".
- **While playing, the view turns pages** instead of sliding, because a strip that slides past was rejected.
- **Scrubbing works as before.** A tap selects a clip, and never seeks. Undo is in the drawer, because an open sheet hides the toolbar.
- **Nothing is dimmed or soloed.** An arrangement is judged in the mix.
- **It is closed and unavailable while recording,** like the other sheets.

### 7. The agent arranges

> **Decision:** `edit_project` gets the operations of decision 3 as further edits: `remove_range`, `repeat_range`, `move_range` (with `copy`), `trim_clip` and `fade`. Each takes a track or `"song"`, and times in seconds or beats. The app finds the nearest beat, unless the edit says `exact`.
> **Rationale:** Models are bad at adding up long lists of times, and a list of clips written by hand is just that. "Beat 33 to 49" is something it can say reliably.
> **Dissent:** _Simplicity_ would offer `SET_TRACK_CLIPS` directly. The evaluation could try it, but the reason above speaks against it.

- **It sees more:** the length of the song, the playhead, the selection, the number of beats and the tempo, and the clips of tracks that are cut. No sound and no lyrics are sent, so the notice before the first request stays true. It gets one more word: "arrangement".
- **Edits in one call build on each other.** The second one sees the clips that the first one made.
- **The answer of the tool holds the new clips and length,** so that a following call does not guess.
- **The selection shows in the chat sheet,** such as "Selected: 0:32 to 0:48", and can be taken off there.
- **The instructions change:** cutting is no longer on the list of what it cannot do. Where a part begins that the user only names ("the chorus") it asks, and suggests selecting it.

### 8. Storage and project file

- **Stored projects:** two optional fields, no new version of the database.
- **Project files:** a file with clips has format version 2, because today's Mawimbi would play it wrongly without noticing. A project without clips is still written as version 1. The new version reads both, and a version 2 file joins the fixtures that may never be changed.
- **The recording is saved whole,** also when most of it is cut away. Goal 1 needs it.

### 9. Memory

> **Decision:** Milestone 1 makes the analysis copy a recording only when the worker is free for it, and adds a script that measures. What comes after that is decided by the phone test (#647).
> **Rationale:** It is the largest known excess and a small change. More would be guessing: no phone has been measured.
> **Dissent:** _Performance_: about 650 MB remain for the sound of eight long stereo tracks, whatever we do about copies. If phones cannot hold that, the next steps are, in this order: 24 kHz for what is only analysed, letting go of the original while a shifted sound plays, and playing long tracks in pieces. Each needs numbers first.

## Verification design

| Goal | Verification | Level | Artifact |
| --- | --- | --- | --- |
| 1, 6, 7 | Each operation on both scopes, at the edges of clips, across several, on empty tracks. Random sequences: clips stay in order, do not overlap and stay inside the recording | unit | `src/features/arrange/__tests__/operations.test.ts` |
| 1, 6 | `checkEdit` refuses overlapping, too short, too many, `NaN` and out-of-range clips. Random edits, all undone, give the same project, and redone the same again | unit | `checkEdit.test.ts`, `ProjectHistory.test.ts` |
| 2 | Noise with 200 random cuts at 44.1 and 48 kHz equals the uncut one, sample by sample; the same from a position between two samples | e2e, in the browser | `e2e/clips.spec.ts` |
| 3 | A tone cut at its peak: no energy outside its band above −60 dB at the joins, and no dip over 3 dB where two pieces of it meet | e2e | same file |
| 4 | Clips of different tones: the live output and the exported file have the same frequency at the same time (10 ms) and level (±0.5 dB). From the start, from the middle of a clip and of a fade; with pitch −2; an echo is still heard after the last clip | e2e | same file |
| 4 | Percepts, notes, beats and lyrics land where the clip is; a tap on a lyric seeks to where it is heard; the length of the song follows, also with the playhead beyond the new end | unit + e2e | `src/features/arrange/__tests__/arrangeTimes.test.ts`, `e2e/clips.spec.ts` |
| 5 | Move a later clip while an earlier one plays: no silence over 50 ms, no jump in level. Remove the one that plays: silent within 100 ms | e2e | `e2e/clips.spec.ts` |
| 8 | Click file, 8 beats repeated three times: every interval in the export is 500 ms (±10), and each attack has its full level. The same with a synthetic drum groove | e2e | `e2e/arrange-beat.spec.ts` |
| 8 | A clip 30 ms ahead of its beat is still 30 ms ahead after a move; the grid goes on where the drums are cut out; without a beat, nothing snaps to one | unit | `src/features/arrange/__tests__/songBeats.test.ts` |
| 9 | Every operation by buttons alone on a 360 × 640 screen; all controls inside the drawer and at least 44 px; drag and edges by touch; a tap does not seek | e2e | `e2e/arrange-drawer.spec.ts` |
| 9 | Closing the drawer: String mode's picture is as before; while playing, the view moves only by whole pages | e2e | same file |
| 10, 11 | The 57 requests of the appendix and of spec 012, three runs each, at least 90 % overall and among the held-out ones. The scripted models still reach 100 % and only the "no change" requests | evaluation + unit | `npm run eval:agent`, `evals/agent/__tests__/` |
| 10 | Each edit becomes the right clips; refusals come with a reason; one request over several tracks is one undo step | unit | `editTool.test.ts` |
| 10 | Scripted server: "repeat this part" with a selection is heard and undone with one tap; the request holds the selection and no sound | e2e | `e2e/agent.spec.ts` |
| 12 | Cut, move, undo, redo, reload: same export each time. The same through a project file in a fresh browser profile | e2e | `e2e/clips.spec.ts`, `e2e/project-file.spec.ts` |
| 13 | The version 1 fixture opens as before; a project without clips writes version 1, one with clips version 2; the version 2 fixture opens and sounds as recorded | unit + e2e | `projectFile.test.ts`, `e2e/project-file.spec.ts` |
| 14 | After 100 edits, playback and export, no further buffers of the recording's size exist (constructor and `createBuffer` counted) | e2e | `e2e/clips.spec.ts` |
| 15 | Eight stereo tracks of four minutes, first opening: the highest value is under half of what the same script gives before the change | script, by hand | `scripts/measure-memory.mjs` |
| 15 | The worker client holds copies for one request at a time; a failed one does not stop the rest | unit | `AnalysisWorkerClient.test.ts` |
| 16 | The whole suite | unit + e2e | `npm test`, `npm run test:e2e:list` |
| Phase | One recording with verse and chorus becomes verse, chorus, verse, chorus: once by the drawer's buttons, once through the scripted agent. Export, reload, export: the same | e2e | `e2e/arranging.spec.ts` |

**Human QA** (one checklist issue, on a phone): joins in real music; whether snapping lands where one would clap, above all without drums; whether the drawer is easy to handle; whether it bothers that the ribbon ends before the echo does; arranging one real song by asking.

**Profiling:** #647, extended by a project with many clips. Close it if eight tracks of four minutes open, play and export without the page reloading.

**New infrastructure:** `measure-memory.mjs` (milestone 1). A fixture with verse and chorus as tones over clicks, a drum groove, and a helper that reads frequency and level over time from an export (milestone 3, before the player is changed).

## Milestones

Each is one pull request, except the prototypes, which are a page to look at.

1. **Memory** (goal 15): the measuring script, then the queue. Independent, and helps long projects on phones at once.
2. **Prototypes of the arrange view,** and the owner's choice. Independent.
3. **Clips that sound right** (goals 1 to 3, 5, 12 to 14): fixture and helpers, `duration` and `clips`, the command, `playClips` live and in the export, project file version 2. No button yet; tests use the bridge.
4. **Everything follows** (goal 4): picture, notes, beats, lyrics, length. Needs 3.
5. **Operations and the beat** (goals 6 to 8). Needs 3.
6. **Arrange drawer** (goal 9). Needs 2, 4 and 5.
7. **The agent arranges** (goals 10 and 11): the new requests first, then the tool. Needs 5; the selection in the chat sheet needs 6.
8. **Close-out:** the phase test, the QA issue, `kb/` and `ROADMAP.md`.

1, 2 and 3 can start side by side, at most two of them building. Milestone 7 costs about $0.70 of the agent's monthly $10 for each full evaluation (171 runs at the 0.4 cents measured in phase 2).

## Open questions

1. **Does the same file begin at the same moment in every browser?** MP3 and AAC files carry a few hundredths of a second of padding that decoders may treat differently. If so, cuts made on a phone would be slightly off on a computer. Not measured, since only Chromium runs here. Milestone 3 adds the check to the phone test, with one MP3 opened on both.
2. **Should the ribbon show an echo that rings on after a cut?** Human QA. If it is missed, the arranged sound of tracks with effects is analysed in the background after an edit.
3. **Should the agent know the lyrics,** so that "repeat the chorus" works by itself? It would send the words of the song to the server, which the notice does not cover today. A decision for the owner, once requests of this kind turn up.

## Appendix: the new test requests

They follow the rules of spec 012's appendix: what is expected is met, and nothing else changed. **Project _Band_** now has times: all five tracks are 3:00 long, and the drums have a beat every 0.5 s from 0:00 on. "Selected" means that 0:32 to 0:48 of the song is selected. Times may be off by one beat. A1 replaces request 38. H marks held-out requests.

| # | Request | Expected |
| --- | --- | --- |
| A1 | Cut the first ten seconds | 0:00–0:10 gone from all tracks; song 2:50 |
| A2 | The intro is too long, start at 0:16 | 0:00–0:16 gone from all tracks; song 2:44 |
| A3 H | Remove bars 5 to 8 | 0:08–0:16 gone from all tracks; song 2:52 |
| A4 | Selected: Repeat this part | once more after itself, all tracks; song 3:16 |
| A5 | Selected: I want to hear this three times in a row | two copies; song 3:32 |
| A6 H | Selected: Start the song with this part too | a copy at 0:00; song 3:16 |
| A7 | Take the guitar out between 0:32 and 0:48 | only the guitar is silent there; song 3:00 |
| A8 | Let the guitar come in at 0:16 | guitar silent until 0:16, the rest of it in place |
| A9 H | Selected: Only drums here | the other four silent there; song 3:00 |
| A10 | Fade out the last five seconds | fade-out of 5 s on all tracks |
| A11 | Fade the vocals in | vocals fade in over 1 to 8 s |
| A12 H | Start the drums one beat later | all of the drums 0.5 s later |
| A13 | Loop the first four bars of the drums through the whole song | 0:00–0:08 of the drums repeated to 3:00; others unchanged |
| A14 | Repeat the chorus | asks where it is |
| A15 H | Selected: Speed this part up | says no |
| A16 | Selected: Swap this part with the 16 seconds before it | order of the two parts reversed, all tracks; song 3:00 |
| A17 H | Kutt alt etter 2:30 | song 2:30; the answer is in Norwegian |
| A18 | Selected: Cut this and put it at the end | the part moved to the end, all tracks; song 3:00 |
