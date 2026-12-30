# 013 — Editing by note, and arranging

**Status:** In progress
**Date:** 2026-12-27 (approved by the owner the same day)
**Issues:** tracking #666; milestones #180 (PR #665, memory), #667, #668, #669, #670, #671, #672, #673, #674; phone test #675

## Summary

Phase 3 of the roadmap (`ROADMAP.md`), reworked on the owner's request of 2026-12-27: **editing starts from what one hears as one thing, a note, and not from a cut in a waveform.** One removes the third note of a solo, makes a phrase softer, or repeats a chorus, and Mawimbi finds where those begin and end.

- **One selection, four widths:** note, phrase, section, track. The same buttons work at each. "Track" is where today's effects are.
- **Cuts respect the material.** They land on beginnings of notes and on beats, never blindly inside a note.
- **Editing happens at the beam** (owner, 2026-12-27). **String mode stays the only view, and there is no editing mode.** One stops the song or steps from note to note, and the note at the beam is the one that is edited.
- **The song strip on top** shows where one is, and frames the phrase or section that is selected.
- **Right of the beam is where one changes tracks,** by swiping up or down, or with the arrows there.
- **Nothing is ever lost.** The recording itself does not change.

Finding notes works well in some material and poorly in other (see Measured). The plan promises only what was measured, and makes a wrong note boundary as easy to correct as a note is to edit.

**Phase 3 is done when** the third note of a solo is removed, and a verse and a chorus are built from one recording, each by hand and by asking, and all of it is the same after a reload.

**Prototypes:** [Editing by note](https://claude.ai/artifact/7j3mXc3yrwkRDCFhcm3jfV), three ways to reach a note, with sound.

## Rules this changes

| Until now | From this phase on |
| --- | --- |
| Single notes inside a recording are not edited; a track is handled as a whole (`ROADMAP.md`, `kb/product.md`) | The note is the unit of editing. A note *within a chord* still is not: the chord is one unit |
| The strip with the whole song shows only while scrubbing (spec 010, owner, 2026-12-26) | It also shows while the edit sheet is open (owner, 2026-12-27) |
| The edited track is raised by lowering the others by 12 dB, and is changed with a swipe anywhere (spec 004) | Focus changes nothing one hears. "Alone" is a button. The swipe is right of the beam |
| Effects belong to a track | Unchanged for whole tracks. For less than a track they can follow later (decision 9) |

**Why the effects drawer did not carry this idea** (read from the code of spec 004): focus is only a change of opacity, from 0.5 to 0.9. The swipe acts on release, so nothing follows the finger and nobody sees where a track goes. The mix heard while editing is not the real one. And String mode shows less than a second, too little to see what an effect does.

## Grounding

**Knowledge base and roadmap**

- `ROADMAP.md`: the scope, and an earlier idea of a strip with the focused track expanded below. After trying it (prototype A), the owner chose the beam instead.
- `kb/product.md`: ease before depth; phones are a first-class target; an edit is judged in the whole mix; the picture shows what is heard, not what is coming; String mode is the only view, without a toggle; a project file opens in every later version.
- `kb/domain.md`: the transport is the only clock; note, beat and lyric times are relative to the recording; an offset that was passed along instead of applied got lost once (#212); without drums, the beat can be half a beat off.
- `kb/verification.md`: listen by measuring, against a second way to the same sound; after undo and redo, reload; an evaluation has to be shown to fail.
- **Spec 010, Guardrails:** changed for the strip, see above. Tap to seek, a scrolling picture and a second view were rejected.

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
| **Many clips cost little, but not all at once.** | 500 clips are scheduled in 9 ms and share the recording's memory. 2,000 that all wait to begin let the sound run at 0.44 of its speed (measured in milestone 3) |
| **Beats are within 3 ms on a steady click,** and 8 beats within 4 ms of their true length. At the start of a click that speeds up, the first three are 64, 40 and 20 ms late. | `findBeats` on two fixtures |
| **Eight stereo tracks of four minutes: about 790 MB when a project is reopened, over 2,200 MB while they are analysed for the first time.** The sound itself is 646 MB (calculated). | Private memory of the page's process, at 44.1 kHz. The first opening was still rising when it was stopped after 100 s, so its peak is higher |

**Finding notes.** 28 recordings annotated by people: 8 vocals (vocadito), 6 guitar solos and 6 guitar accompaniments (GuitarSet), 5 bass lines and 3 drum loops (IDMT). F is the balance of notes found and notes right, 1 is perfect. A note counts if it begins within 50 ms and has the right pitch.

| Material | Notes, as the app finds them today | Notes, one at a time and stricter | Beginnings only, best method |
| --- | --- | --- | --- |
| Guitar solo | 0.78 | **0.84** | 0.89, from notes |
| Chords | 0.77 | does not apply | **0.86**, from notes or onsets |
| Bass | 0.31 | 0.72 | **0.89**, from onsets |
| Vocals | 0.51 | 0.62 | 0.64, from notes |
| Drums | does not apply | does not apply | **0.97**, from onsets |

- **Vocals have a low ceiling.** Two people who annotated the same singing agree with each other at 0.76.
- **Bass is held back by a constant.** `MelodyExtractor` ignores everything below 55 Hz. In the five bass lines, 9 to 64 % of the notes are lower.
- **Ends are found worse than beginnings.** With the end counted too, the best results are 0.64 (solo), 0.47 (chords), 0.43 (vocals) and 0.42 (bass).
- **Notes touch.** Just before the next note begins, 85 % (vocals), 76 % (solo) and 70 % (bass) are within 20 dB of their peak. So a note has to end where the next begins.
- **About 40 % of beats fall inside a note** (solo 41 %, chords 39 %, 336 beats each). Cutting on beats alone cuts into notes.
- **One note cannot be taken out of a chord cleanly.** A simple harmonic filter, told the true notes, leaves it about 12 dB quieter in 66 tries, not gone; 57 of them share overtones with another note.
- **Not measured:** full mixes, distorted guitars, piano, strings, background noise, and finding phrases.

**Milestone 2 (2026-12-27)** checked this on 77 recordings more, with `npm run eval:notes`. The limits that tell doubtful notes from sure ones were set with all of them in view. F for notes and beginnings:

| Material | The 28 above | 77 new ones |
| --- | --- | --- |
| Guitar solo | 0.84 / 0.90 | 0.91 / 0.93 (12) |
| Chords | – / 0.87 | – / 0.86 (12) |
| Bass | 0.72 / 0.89 | 0.72 / 0.83 (12) |
| Vocals | 0.63 / 0.68 | 0.56 / 0.64 (32) |
| Drums | – / 0.97 | – / 0.97 (9) |

**Phrases** are not measured, since nobody annotated them. By the rule of thumb they are 2 to 3 seconds long in the middle, 6 to 10 notes. A drum loop is almost always a single phrase, because it has no pauses.

The stricter settings were chosen on the same recordings, so real results will be somewhat lower. The IDMT recordings may not be redistributed. vocadito and GuitarSet (CC BY 4.0) may become fixtures.

**The likeliest cause of the excess, from the code:** `AnalysisWorkerClient` copies the whole recording for every request at the moment of asking. The worker does one after the other, so the copies for all tracks wait side by side, and later once more for notes and for beats.

## Goals

**Notes**

- **N1. A note is picked by stopping at it or stepping to it,** and can be removed, moved, and made softer or louder, also on a phone.
- **N2. The same works for a phrase, a section and the whole track,** with the same buttons.
- **N3. No edit leaves half a note behind** or clicks, as long as the boundary is right.
- **N4. A wrong boundary is corrected in two taps:** split a note or join two. The correction is kept.
- **N5. Pitch and length of a note** can be changed.
- **N6. Tracks come into focus one after the other** by a swipe up or down to the right of the beam, which follows the finger, and by visible arrows there. It works at any time except while recording, with or without a sheet open.
- **N7. Effects on whole tracks work as today.**
- **N8. Notes are found at least as well as measured above** in the third and fourth columns, on the recordings that may be committed.

**Clips**

1. **The recording never changes.** Whatever is cut can be brought back, in this session by undo and later by pulling the edge out again.
2. **A cut alone is not heard.** A track that is only split sounds exactly as before.
3. **No clicks** where pieces begin, end or meet.
4. **Everything follows the clips:** playback from any position, export, pitch and effects, the picture, the beat, the lyrics, the length of the song.
5. **Editing while playing** works without a gap.

**Arranging**

6. **Split, remove, move, trim, repeat and fade,** each one undo step.
7. **For one track or for the whole song.** An edit on one track leaves everything else in its place. An edit on the whole song makes the song shorter or longer.
8. **On notes and on the beat.** Cuts land where notes begin, moves land on the beat where it is known, and a repeated part keeps the pulse.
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
- **Single notes within a chord,** and single drums that sound together. The measurements speak against promising it. Better separation is a later project.
- **Timbre of a single note,** and effects on less than a track (decision 9).
- **Writing new notes.** Only what was recorded is edited.
- **Volume changes over time.** A fade belongs to the beginning or end of a clip and is no longer than the clip. (Replaced by spec 015: a fade is a curve.)
- **Bars and time signatures.** The app finds beats, not where a bar begins. When the user says "bar", the agent counts four beats and says so.
- **Finding the chorus by itself,** from sound or lyrics (open question 3).
- **An editing mode, or any second view.** String mode is played, scrubbed and zoomed as before. The only things added to its picture are the bright selected note, and the arrows and dots right of the beam.
- **Named parts** such as "Verse 1".

## Design

The council was held inline, with the lenses architect, adversary, simplicity, product, performance and verification. Memory settled the one real conflict (decision 2), so the parallel form was not needed.

### 0. A note is how one selects, a clip is how it is stored

> **Decision:** Notes are found, not stored as edits. `getEvents(track)` gives the notes of a recording, each with a beginning, an end, pitches, and the phrase it is in. Editing a note cuts the clip around it (decision 1) and changes that piece. The user never sees the word "clip".
> **Rationale:** Notes, phrases, sections and tracks need one mechanism, and undo, export, storage and the agent see only that. An edit stays right if a later version finds notes differently.
> **Dissent:** _Simplicity_ would store the notes and play them one by one. Rejected: every missed or wrong note would then be a fault in the sound of a track that nobody edited.

- **What one unit is depends on the material.** Vocals, bass and solos: a note. Chords: all that is struck together. Drums: a hit. It is chosen from how the track sounds, not from the recognised instrument (open question 4). The user can change it (`SET_TRACK_UNIT`).
- **Where it begins and ends:** from 10 ms before it begins to 10 ms before the next one begins, with fades of 8 ms. What rings on belongs to the note.
- **Beginnings** come from the onset detector for bass and drums, from the notes for solos, vocals and chords. The lowest frequency goes down to 30 Hz.
- **A phrase** ends at a pause or after a long note. **A section** is a range that the user widens by phrases; Mawimbi does not find sections. Both are rules of thumb and shown as what they are: a suggested selection that can be widened or narrowed.
- **Corrections are kept with the track:** `Track.boundaries?: { split: number[], joined: number[] }`, in time of the recording. They are undone like any edit.

> **Decision:** A note belongs to where it begins. When a range is removed, repeated or moved, the notes that begin in it go along, whole. A note held over from before the range rings on, but fades within one beat after the cut.
> **Rationale:** That is how one hears it, and it solves the 40 % of beats that fall inside a note.
> **Dissent:** _Adversary_: a chord that rings on may clash with what now follows. Hence the fade, and human QA.

### 1. A track has a list of clips that point into its recording

> **Decision:** `Track.clips?: Clip[]`, where a clip is `{ id, start, offset, length, fadeIn?, fadeOut?, gainDb?, semitones?, stretch? }`: where it is in the song, where it begins in the recording, how long it is, and what was changed about it. Clips are ordered by their beginning. They may overlap, and then both sound, so that a note moved close to another does not cut it off. Without the field, the track is its whole recording at `startTime`, as today.
> **Rationale:** An optional field needs no storage upgrade, and a track that nobody cuts stays exactly what it is. Sound, notes, beats and lyrics stay stored once, by track.
> **Dissent:** _Architect_ would separate recordings from tracks in the storage now, since phase 4 needs several per track. Rejected for now: until then every recording would have exactly one track. Phase 4 can add an optional `recordingId` to the clip, with the track's own as default. _Adversary_: two ways to say the same (`startTime`, `clips`) invite bugs. So one function, `getClips(track)`, answers for both, and nothing else reads `startTime` for the position of sound.

- **The project learns how long a recording is.** `Track.duration` comes with `ADD_TRACK`. Tracks saved before get it when their sound is loaded, as they do for the volume. Without it, a cut could not be checked.
- **Limits:** a clip is at least 50 ms long, and a track has at most 2,000, since notes make more pieces than parts do. Milestone 3 measured 2,000.
- **An empty list is allowed.** The track is then silent and stays.

### 2. Clips are scheduled, not rendered

> **Decision:** One function, `playClips(context, recording, clips, output, position, when)`, plays the clips from a position in the song, on any context. It starts only what begins in the next 4 seconds, and is asked for more once per second, live and in the export (milestone 3 measured why). It takes over from `Tone.Player`, inside `TrackPlayer`.
> **Rationale:** All clips share one recording in memory. Playback and export cannot differ, because they are the same code. Fades are calculated for the position at which playback starts, which `Tone.Player` does not do.
> **Dissent:** _Simplicity_ prefers to write the arranged track into one new buffer: nothing after it would have to change, and joins would be right by construction. It costs a second copy of every arranged track, about 80 MB for four minutes, and a third with pitch. Memory is this phase's scarcest thing.

- **Whole samples.** Positions are rounded to samples, and each piece is asked to be a quarter of a sample shorter, which measured exact.
- **Where the recording simply runs on** and nothing differs, two clips are played as one. That makes goal 2 true by construction.
- **Every other edge** gets a crossfade of 10 ms, for which the ending clip plays on if the recording has more.
- **An edit while playing** starts the new set and fades the old one out within 20 ms, as `TrackPlayer` does today for pitch. Clips that did not change are not touched.
- **Pitch of a track** exchanges the recording under the clips. **Pitch and length of a note** are rendered for that piece alone, with the library that shifts tracks today, and kept in memory by clip. A note of one second is about 0.4 MB in stereo. **Effects** come after the clips, so an echo rings on into the pause after a cut, live and in the export.
- **Loudness gain and the fader** still come from the whole recording, so cutting never changes the level.

### 3. Two commands, and operations that are plain functions

> **Decision:** The history gets `SET_TRACK_CLIPS { trackId, clips }`, and `SET_TRACK_BOUNDARIES` for corrections, both checked like all others. `remove`, `repeat`, `move` and the rest are pure functions in `features/arrange/` that turn lists of clips into lists of clips. Screen and agent both use them.
> **Rationale:** Undo is exact without any code per operation, as for `SET_TRACK_ORDER`. An edit to the whole song is one `edit` with a command per track, which is all or nothing already.
> **Dissent:** _Verification_: the history then no longer says what the user did, only the result. The list of changes under the agent's reply therefore describes the difference: "Guitar · cut, 3:00 → 2:44".

| Operation | On a note, phrase, section or track | On the whole song |
| --- | --- | --- |
| **Remove** a range | leaves silence | closes the gap, the song gets shorter |
| **Softer, louder** | steps of 3 dB, from −24 to +9 | — |
| **Pitch and length** | semitones, up to 12 either way; length from half to double | — |
| **Repeat** a range, n times or until a time | lays the copies after it, in place of what is there | inserts them, the rest moves back |
| **Move or copy** a range to a time | lays it there; a note joins what is there, a longer range replaces it | inserts it there; what was after it closes up |
| **Trim** a clip | moves its beginning or end, at most to the end of the recording or to its neighbour | — |
| **Fade** in or out | on the clip at the edge of the range | on every track |

> **Decision:** "One track: all else stays. Whole song: time is inserted or removed." There is no switch for it.
> **Rationale:** It is what each case needs. If removing a note pulled the rest of the guitar forward, it would leave the beat of the band. If removing an intro left silence, nobody would want it.
> **Dissent:** _Adversary_: a repeated part replaces what was there. One undo brings it back, and so does "Restore".

**What is removed can be stepped to** and offers "Restore" (decision 6).

**Repeating makes copies, not a "loop" object.** Each copy can be trimmed or removed like any clip, and there is nothing new to learn. The price: a change to a repeated part does not reach its copies. One would undo, change, and repeat again.

**Muted tracks are part of the whole song.** Otherwise they would be in the wrong place when they come back.

### 4. The beat is that of the song as it is arranged

> **Decision:** The beats of the leading track (`selectBeatTrack`) go through its clips and so move with them. Where it is silent, they go on at the last interval. A cut goes to the beginning of the note nearest to the beat, if one is within a quarter of a beat, and to the beat otherwise. Moves go in half beats. What is moved keeps its place within the beat: what sat a little ahead of a beat sits as much ahead of the new one.
> **Rationale:** People do not play to a fixed grid, and a grid from one BPM number would drift away from the recording within a verse. Keeping the place within the beat works for a guitar whose own beat nobody knows.
> **Dissent:** _Adversary_: moving the drums moves the grid they snap to. While a clip is being moved, the grid is therefore made without it. _Product_: when the beat is half a beat off (`kb/domain.md`), every cut is too. So snapping is a switch in the sheet, "On the beat".

- **Cuts land 10 ms ahead of the note or beat.** The crossfade is then over when the attack comes, and beats that are found up to 3 ms late do not cut into it. Both ends shift alike, so lengths stay.
- **Without a known beat,** edges snap to the playhead and to edges of other clips.

### 5. What is known about a recording is rearranged, not analysed again

> **Decision:** Percepts, notes, beats and lyrics stay stored for the whole recording. Pure functions (`arrangePercepts`, `arrangeTimes`) lay them out by the clips before they reach the picture, the beat and the lyrics.
> **Rationale:** The picture follows a cut at once, without an analysis, and nothing stored today becomes outdated.
> **Dissent:** _Product_: effects sound past the end of a clip, but the ribbon ends with it, and the picture is meant to show what is heard. Analysing the arranged sound again after each edit would take seconds per cut. Human QA decides whether it is missed (open question 2).

One frame of the picture is 25 ms, so an edge can be drawn that much off. The sound is exact.

### 6. The beam, the strip and the edit sheet

> **Decision:** One edits in String mode itself, at the beam (prototype C, chosen by the owner on 2026-12-27). The tools are in a bottom sheet like the mixer's, opened from the toolbar. The picture above it does not change. String mode is the main view throughout, and nothing is entered or left (owner, 2026-12-27).
> **Rationale:** The beam already holds what was just heard, and that is the thing one wants to change. There is nothing new to learn.
> **Dissent:** _Product_: under a second is visible, so a phrase, a section or a chorus cannot be seen at the beam. The strip has to carry that, which makes it more than decoration. If arranging a whole song turns out to be hard this way, the large track of prototype A is the known alternative (human QA).

- **The selected note is the one at the beam,** always: of the track in focus, the last one that began. Pausing, scrubbing and playing therefore select by themselves, and the picture never moves on its own to do it. With the sheet open and the song paused, that note is drawn bright, and the sheet says its name and number.
- **Stepping:** ‹ and › in the sheet go to the note before or after.
- **Reaching further:** Note, Phrase, Section, Track and Song are steps in one row. ‹ and › then go by phrase or section. "Song" means all tracks at once.
- **The strip frames the selection,** and shows the playhead. Its frame gets wider and narrower by one phrase, or by one beat, with buttons. On a phone, one point on the strip is about half a second of a three-minute song, too coarse to pick notes with a finger. So the strip shows, and the beam selects.
- **Playing a selection** shows it bright as it passes the beam.
- **Right of the beam is the place to change tracks** (owner, 2026-12-27). It is a quarter of the width, about 90 px on a phone, and holds no sound yet to be heard. Swiping up or down there brings the next track to light as far as the finger has moved, while the other dims. Let go early, and it goes back.
- **Visible there, without a gesture** (owner, 2026-12-27): a faint arrow at the top and at the bottom, 44 px each, and between them a dot for each track in its hue, the one in focus larger. They announce no notes, so the rule for this area holds.
- **Left of the beam, nothing changes.** A sideways drag scrubs, wherever it begins. A swipe up or down there does nothing, so scrubbing can never change the track by accident. Today's track swipe of the effects sheet moves to the new place.
- **One focus everywhere.** The mixer, the effects sheet and the edit sheet all act on the track in focus, and focus alone changes nothing one hears.
- **After each edit the place is played again,** from two beats before, in the mix or alone.
- **A removed note** is a dashed outline at the beam when one steps to it, with "Restore".
- **A tap never seeks.** Undo is in the sheet, because an open sheet hides the toolbar. It is unavailable while recording.
- **The selection stays when the sheet closes,** so that one can ask the agent about "this note".

**The prototypes that were not chosen:** A, the focused track large below the strip (largest notes, but a second kind of picture), and B, all tracks in one picture (any note can be tapped, but they are small and overlap).

### 7. The agent arranges

> **Decision:** `edit_project` gets the operations of decision 3 as further edits: remove, repeat, move (with `copy`), volume, pitch, length and fade. Each takes a track or `"song"`, and *what*: notes by number, a phrase by number, the selection, or a range in seconds or beats. Numbers are those that the screen shows. The app finds the note or beat.
> **Rationale:** Models are bad at adding up long lists of times, and a list of clips written by hand is just that. "Note 3" or "beat 33 to 49" is something it can say reliably.
> **Dissent:** _Simplicity_ would offer `SET_TRACK_CLIPS` directly. The evaluation could try it, but the reason above speaks against it.

- **It sees more:** the length of the song, the playhead, the selection, the number of beats and the tempo, the changes made to notes, and for each track the number of notes and phrases. The notes themselves (time, length, pitch) are sent only for the selection and the focused track, at most 200. No sound and no lyrics are sent. The notice before the first request gets the words "arrangement and notes".
- **Edits in one call build on each other.** The second one sees the clips that the first one made.
- **The answer of the tool holds the new clips and length,** so that a following call does not guess.
- **The selection shows in the chat sheet,** such as "Selected: 0:32 to 0:48", and can be taken off there.
- **The instructions change:** cutting is no longer on the list of what it cannot do. Where a part begins that the user only names ("the chorus") it asks, and suggests selecting it.

### 8. Storage and project file

- **Stored projects:** two optional fields, no new version of the database.
- **Project files:** a file with clips has format version 2 (and 3 if a clip has a pitch or length of its own, which version 2 would drop), because today's Mawimbi would play it wrongly without noticing. A project without clips is still written as version 1. The new version reads both, and a version 2 file joins the fixtures that may never be changed.
- **The recording is saved whole,** also when most of it is cut away. Goal 1 needs it.

### 9. Effects: whole tracks as today, less than a track as an option

"Track" is the widest step of the selection. There the sheet shows the effects of today, with the same settings, sound and storage. **This is part of the plan.**

**Effects on a note, a phrase or a section** can be tried with Echo in the prototype. The owner approved the plan without them (2026-12-27), so they are not part of this phase and can follow later:

| | What it takes | Cost |
| --- | --- | --- |
| **Echo and reverb** | One further echo and reverb per track, and for each piece how much of it is sent there. They ring on past the piece by nature | One more milestone, about the size of milestone 6. Computing power grows per track that uses it, not per note |
| **Effects that change the sound itself** (distortion and the like), and brightness as a first step to timbre | A chain of its own for each different setting on a track | One more milestone, and a limit on how many settings a track may have. Unmeasured on phones |

> **Recommendation:** Echo and reverb first, after milestone 8. The rest later.

### 10. Memory

> **Decision:** Milestone 1 makes the analysis copy a recording only when the worker is free for it, and adds a script that measures. What comes after that is decided by the phone test (#647).
> **Rationale:** It is the largest known excess and a small change. More would be guessing: no phone has been measured.
> **Dissent:** _Performance_: about 650 MB remain for the sound of eight long stereo tracks, whatever we do about copies. If phones cannot hold that, the next steps are, in this order: 24 kHz for what is only analysed, letting go of the original while a shifted sound plays, and playing long tracks in pieces. Each needs numbers first.

## Verification design

| Goal | Verification | Level | Artifact |
| --- | --- | --- | --- |
| N1, N2, N6 | At 360 × 640: step to the third note, remove it, restore it; scrub and let go, and the last note that began is selected, without the picture moving; pause, and the last note heard is; widen to phrase, section, track, and the strip frames exactly that; right of the beam, swipe half way and let go, swipe fully, and the same with the arrows, with the sheet open and closed; the same swipe left of the beam changes nothing. Controls at least 44 px | e2e | `e2e/edit-notes.spec.ts` |
| N3 | A melody of tones that touch: after removing one, its frequency is 50 dB down, its neighbours are unchanged beyond the fades, and no click. Moved, softer and louder likewise | e2e | same file |
| N3 | A held note across a cut rings on and is gone after one beat; a note that begins in the range goes along whole | unit + e2e | `operations.test.ts`, `e2e/edit-notes.spec.ts` |
| N4 | Split, join, undo, reload: the boundaries are kept, and go through the project file | unit + e2e | `events.test.ts`, `e2e/edit-notes.spec.ts` |
| N5 | A tone moved by 3 semitones has the new frequency (±10 cents) and the same length; twice as long, the same frequency | e2e | same file |
| N7 | The effects tests of today, unchanged | e2e | `e2e/effects-drawer.spec.ts`, `e2e/effects-offline-context.spec.ts` |
| N8 | Notes and beginnings on annotated recordings, by material; fails below the agreed numbers. It also has to fail with a detector that is made worse on purpose | script, by hand | `npm run eval:notes`, `evals/notes/` |
| 1, 6, 7 | Each operation on both scopes, at the edges of clips, across several, on empty tracks. Random sequences: clips stay in order and inside the recording | unit | `src/features/arrange/__tests__/operations.test.ts` |
| 1, 6 | `checkEdit` refuses too short, too many, `NaN` and out-of-range clips. Random edits, all undone, give the same project, and redone the same again | unit | `checkEdit.test.ts`, `ProjectHistory.test.ts` |
| 2 | Noise with 200 random cuts at 44.1 and 48 kHz equals the uncut one, sample by sample; the same from a position between two samples | e2e, in the browser | `e2e/clips.spec.ts` |
| 3 | A tone cut at its peak: no energy outside its band above −60 dB at the joins, and no dip over 3 dB where two pieces of it meet | e2e | same file |
| 4 | Clips of different tones: the live output and the exported file have the same frequency at the same time (10 ms) and level (±0.5 dB). From the start, from the middle of a clip and of a fade; with pitch −2; an echo is still heard after the last clip | e2e | same file |
| 4 | Percepts, notes, beats and lyrics land where the clip is; a tap on a lyric seeks to where it is heard; the length of the song follows, also with the playhead beyond the new end | unit + e2e | `src/features/arrange/__tests__/arrangeTimes.test.ts`, `e2e/clips.spec.ts` |
| 5 | Move a later clip while an earlier one plays: no silence over 50 ms, no jump in level. Remove the one that plays: silent within 100 ms | e2e | `e2e/clips.spec.ts` |
| 8 | Click file, 8 beats repeated three times: every interval in the export is 500 ms (±10), and each attack has its full level. The same with a synthetic drum groove | e2e | `e2e/arrange-beat.spec.ts` |
| 8 | A clip 30 ms ahead of its beat is still 30 ms ahead after a move; the grid goes on where the drums are cut out; without a beat, nothing snaps to one | unit | `src/features/arrange/__tests__/songBeats.test.ts` |
| 9 | Every operation by buttons alone on a 360 × 640 screen; a tap does not seek | e2e | `e2e/edit-song.spec.ts` |
| 9 | Opening and closing the edit sheet, while playing and while paused, changes neither time, sound, zoom nor ribbons, apart from the bright note | e2e | same file |
| 10, 11 | The 65 requests of the appendix and of spec 012, three runs each, at least 90 % overall and among the held-out ones. The scripted models still reach 100 % and only the "no change" requests | evaluation + unit | `npm run eval:agent`, `evals/agent/__tests__/` |
| 10 | Each edit becomes the right clips; refusals come with a reason; one request over several tracks is one undo step | unit | `editTool.test.ts` |
| 10 | Scripted server: "repeat this part" with a selection is heard and undone with one tap; the request holds the selection and no sound | e2e | `e2e/agent.spec.ts` |
| 12 | Cut, move, undo, redo, reload: same export each time. The same through a project file in a fresh browser profile | e2e | `e2e/clips.spec.ts`, `e2e/project-file.spec.ts` |
| 13 | The version 1 fixture opens as before; a project without clips writes version 1, one with clips version 2; the version 2 fixture opens and sounds as recorded | unit + e2e | `projectFile.test.ts`, `e2e/project-file.spec.ts` |
| 14 | After 100 edits, playback and export, no further buffers of the recording's size exist (constructor and `createBuffer` counted) | e2e | `e2e/clips.spec.ts` |
| 15 | Eight stereo tracks of four minutes, first opening: the highest value is under half of what the same script gives before the change | script, by hand | `scripts/measure-memory.mjs` |
| 15 | The worker client holds copies for one request at a time; a failed one does not stop the rest | unit | `AnalysisWorkerClient.test.ts` |
| 16 | The whole suite | unit + e2e | `npm test`, `npm run test:e2e:list` |
| Phase | One recording with verse and chorus becomes verse, chorus, verse, chorus: once by the sheet's buttons, once through the scripted agent. Export, reload, export: the same | e2e | `e2e/arranging.spec.ts` |

**Human QA** (one checklist issue, on a phone): single notes removed, moved and shifted in real recordings, singing above all; joins in real music; whether held notes that ring on fit; whether snapping lands where one would clap; whether the edit sheet is easy to handle; whether phrases and parts of a song can be found with only the strip to see them; whether it bothers that the ribbon ends before the echo does; arranging one real song by asking.

**Profiling:** #647, extended by a project with many clips. Close it if eight tracks of four minutes open, play and export without the page reloading.

**New infrastructure:** `measure-memory.mjs` (milestone 1). A fixture with verse and chorus as tones over clicks, a drum groove, and a helper that reads frequency and level over time from an export (milestone 3, before the player is changed).

## Milestones

Each is one pull request. The prototypes are done, and the owner chose C.

1. **Memory** (goal 15): the measuring script, then the queue. Independent of everything below.
2. **Finding notes** (N4, N8): the evaluation first, then settings by material, lower bass, phrases, corrections as data. Independent.
3. **Clips that sound right** (goals 1 to 3, 5, 12 to 14): fixtures and helpers, `duration` and `clips` with volume, the command, `playClips` live and in the export, project file version 2. No button yet.
4. **Everything follows** (goal 4): picture, notes, beats, lyrics, length. Needs 3.
5. **Edit notes** (N1 to N4, N6, N7): the edit sheet, stepping at the beam, changing tracks right of it, and the strip with its frame, with remove, move, softer and louder. Needs 2 and 4. **From here on the owner can try it.** Built: a tap moves by half a beat and changes the volume by 3 dB, a section begins with the phrase at the beam, and a held note that rings on across a cut is left to milestone 7, where time is taken out.
6. **Pitch and length of a note** (N5). Needs 5. Built: a tap changes the pitch by a semitone and the length by a fourth of the way to double. The attack of a note is not stretched. Not offered for drums. On the whole track, pitch is the setting of the effects sheet.
7. **Arrange the song** (goals 6 to 9): repeat, whole-song edits, fades, snapping. Needs 5. Built: "Song" is a width of its own, counted in beats from the beam, and a second page of buttons has repeat, copy, move and fades. A note that lasts more than four beats past a cut goes on there although it began in the removed part (differs from decision 0), or a pad would leave a hole. "Until a time" has no button and is left to milestone 8.
8. **The agent edits notes and arranges** (goals 10 and 11): the new requests first, then the tool. Needs 6 and 7. Built: `restore` is an edit too, for "undo what I did to the third note". A part of a single track can be repeated until a time. Seconds that are close to a beat count as that beat. Restored by the agent, a note goes back to where the notes around it are now. The full evaluation passed 195 of 195 runs (held out: 63 of 63), nine of ten within 3.3 s.
9. **Close-out:** the phase test, the QA issue, `kb/` and `ROADMAP.md`.

1, 2 and 3 can start side by side, at most two of them building. Each full evaluation of the agent costs about $1.80 of the monthly $10 (195 runs at 0.9 cents, measured in milestone 8; the estimate was $0.80). The notes and the longer tool are what costs more.

## Open questions

1. **Does the same file begin at the same moment in every browser?** MP3 and AAC files carry a few hundredths of a second of padding that decoders may treat differently. If so, cuts made on a phone would be slightly off on a computer. Not measured, since only Chromium runs here. Milestone 3 adds the check to the phone test, with one MP3 opened on both.
2. **Should the ribbon show an echo that rings on after a cut?** Human QA. If it is missed, the arranged sound of tracks with effects is analysed in the background after an edit.
3. **Should the agent know the lyrics,** so that "repeat the chorus" works by itself? It would send the words of the song to the server, which the notice does not cover today. A decision for the owner, once requests of this kind turn up.

4. **Is the instrument that Mawimbi recognises good enough to choose the unit?** Answered in milestone 2: no. On 105 recordings it names 9 of 17 bass lines, 5 of 12 drum loops and 35 of 40 voices, and it cannot tell a solo from chords on the same guitar. The sound itself gets all 105 right: hits have hardly any sure note for each onset, and in chords most of the time is filled by notes struck together. The limits were read off the same recordings, but lie in wide gaps. The instrument only helps to tell a bass from a low voice.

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

**For notes,** the project also has a guitar solo of 24 notes in 4 phrases. "Note selected" means note 3 of it.

| # | Request | Expected |
| --- | --- | --- |
| A19 | Remove the third note of the solo | only note 3 is gone; nothing else moved |
| A20 | Make the second phrase softer | the notes of phrase 2 are 1 to 9 dB softer, all alike |
| A21 H | Note selected: This one should come a little later | note 3 is later by at most one beat |
| A22 | Note selected: Up a whole tone | note 3 two semitones higher |
| A23 H | Hold the last note of the solo longer | the last note longer, same pitch |
| A24 | Take the third out of the first chord of the guitar | says no, and that a chord is one unit |
| A25 H | Undo what I did to the third note | note 3 as recorded, other edits stay |
| A26 | Fjern den siste frasen i soloen | phrase 4 is gone; the answer is in Norwegian |
