# 014 — Editing by touch: zoom to select, hold to change

**Status:** Issues filed
**Date:** 2026-12-28, approved by the owner the same day
**Issues:** #696 (tracking), #697 to #705 (steps 1 to 9)

## Summary

Selecting a part of a song on a phone, and changing it, becomes something one does to the ribbons instead of with 28 buttons. **Pinching out shows more of what was just heard, and with a drawer open, what the picture shows is what is selected**: a note, a phrase, a section, everything. Holding a finger still lifts the selection; then up and down is pitch, sideways is time, and a pinch is length. Sliders do the same in exact steps. Effects work the same way, from the whole mix down to one note, in a drawer of their own.

The gestures belong to the open drawer and end with it. String mode, as it looks and plays when nobody zooms out, does not change.

**Prototype,** with sound: [Select and edit by touch](https://claude.ai/artifact/NWUXJcpTkfP1Gn4YsfPoMs).

## What the owner decided (2026-12-28)

1. **Zoom selects** (prototype A). "The gestures for manipulating the parts, plus the zoom in/out feel very natural and tactile."
2. **No tapping or dragging in the song strip** (prototype B). It "feels awkward when it replaces the primary timeline/string/ribbon interactions". The strip shows; it is never touched.
3. **No selection that grows while one holds** (prototype C). A time-dependent press "is stressful".
4. **An open drawer is a spring-loaded mode.** Opening it enables its gestures in the timeline, closing it ends them. Without the Edit or Effects drawer, a vertical swipe does nothing.
5. **"Pinch to zoom always works, like timeline scroll does,"** with or without a drawer.
6. **Hold, then drag for pitch and time or pinch for length,** is right.
7. **Nothing ahead of the beam.** Zooming out must not cost "the current mode and the mental model that builds".
8. **Effects and edits stay apart:** effects change the result, edits the source. Both apply to what is selected, in a hierarchy from the mix over track, section and phrase to the note.
9. **The view stays the same when a drawer opens or closes.** "Sudden zooms and pans can be jarring and confusing."

**Changed by the owner on 2026-12-29** (`kb/decisions.md`, "Edit and Effects are two panels, and the mix comes first"): the drawers have no path, no arrows and no switch between them. Where this spec speaks of tapping the path, only the zoom and swipes are left. The mix is what a project opens with.

**Changed by the owner on 2026-12-30** (spec 016): decision 6 no longer holds. Buttons in Edit choose what a drag changes, up and right are the same, and a pinch on a held part does nothing. Where this spec speaks of dragging for pitch and time or pinching for length, spec 016 counts.

### Rules this changes

| Until now | From this spec on |
| --- | --- |
| Right of the beam, a swipe changes tracks at any time (spec 013, N6 and decision 6) | Only while Edit or Effects is open. The arrows and dots there appear and go with the drawer. Since 2026-12-29, a tint in the colour of the track, and its icon between the arrows instead of dots (`kb/decisions.md`) |
| "There is no editing mode" (spec 013, decision 6; `kb/product.md`) | An open drawer is one, for as long as it is open. String mode is still the only view |
| Buttons choose the width: note, phrase, section, track, song (spec 013) | The zoom does. The same steps can be tapped in the drawer |
| Zoom ends at 1.5 s of history (spec 010, decision 10) | It goes on to everything heard so far. From today's default zoom inwards, nothing changes |
| Effects belong to a track (spec 004; spec 013, decision 9) | To whatever is selected, also the whole mix |

## Grounding

**Knowledge base**

- `kb/product.md`: the picture shows what was heard, not what is coming; a strip sliding past is what the owner rejected; an edit is judged in the mix; one knob per effect; mobile first.
- `kb/domain.md`, `src/features/stringmode/CLAUDE.md`, `src/features/timeline/CLAUDE.md`, `src/features/workstation/CLAUDE.md`: the traps named below.
- `kb/verification.md`: touch paths need CDP touch events; read the canvas with `pictureAt`; test persistence by reloading.

**Issues and specs**

- Spec 010, decision 10: the history grows with the square root of the zoom, because in full proportion the slide share reaches 61 %, against 15 % at the default zoom.
- Spec 013: notes, phrases, clips, and every edit operation. All of it stays; this spec changes how one reaches it.
- #675, the phone test of spec 013, has not been done. Its questions on the edit sheet and on finding parts with the strip fall away with this spec. Those on how edits sound stay.
- #562 (time stretch) stays for phase 4.

**Code read**

- `useTimelineZoom` pinches through touch events and sets `pixelsPerSecond` (50 to 800), which sets the scroll pace and, through `atZoom`, the history.
- `PhantomScroller` is a native sideways scroller, so the browser owns a horizontal drag once it begins and then takes the pointer away (`pointercancel`).
- `useTrackSwipe`, `TrackSwitcher` and `OverviewStrip` already know which sheet is open (`sheet` in `StringTimeline`).
- `flowRenderer` keeps three pages of 25.6 s per line on the graphics card, one frame per 25 ms. It cannot show more than about 50 s, and beyond a few seconds it would skip frames between pixels.
- `songLight` (`overview.ts`) already draws a whole song in miniature by keeping the loudest moment per column.
- With a note selected, the edit sheet has 28 buttons on two pages (`NoteControls`, `EditWidths`, `EditBottomSheet`).
- `SpaceSend` and `SharedSpace`: one reverb for all tracks, after volume, mute and solo.
- `TrackPieces` renders notes with their own pitch or length beforehand and keeps them by key.

**Measured for this spec**

- `renderPiece`, stereo at 44.1 kHz, desktop Chromium: 5 s of sound in 0.2 s, 60 s in 2.1 s, four minutes in 8.1 s. A rendered minute takes 21 MB. **No phone has been measured.**
- The prototype's gestures were tested with simulated touches at 390 × 740, and its sound by measurement. Only the owner has used it by hand.

**Outside sources**

- WCAG 2.2 asks for another way beside [dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements) and beside [gestures with several fingers or along a path](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures). Goal 9 follows from it.

## Goals

**Moving and zooming**

1. **Scroll, pinch and tap work with and without a drawer.** The zoom stays as the user left it, also while playing and when a drawer opens or closes.
2. **Zooming out goes on to everything heard so far,** and never shows anything ahead of the beam.
3. **From the default zoom inwards, the picture is exactly today's.**

**Selecting, while Edit or Effects is open**

4. **What the picture shows is selected.** Opening or closing a drawer changes neither zoom nor position. Nothing else moves the view suddenly either: it moves with the finger, or glides after a tap that asked for it.
5. **A sideways swipe comes to rest at a part,** with its end at the beam, so that all of it has been heard. With everything selected, it scrolls freely.
6. **A swipe up or down right of the beam changes the track,** with the whole mix as one stop.
7. **Closed, none of this happens:** swiping vertically and holding do nothing, and nothing of it is drawn.

**Changing**

8. **In Edit, holding lifts the selection.** Then up or down changes pitch, sideways time, and a second finger length. Letting go applies it as one undo step; a gesture that is interrupted changes nothing.
9. **Everything can also be done by tapping, and by keyboard:** steps for the selection, and a slider for each change with a tap at either end for one step.
10. **Nothing that the edit sheet can do today is lost.**
11. **Effects apply to the selection:** the mix, a track, a section, a phrase or a note. A wider effect comes on top of a narrower one.
12. **What is heard, exported, saved, reloaded and opened from a project file is the same.** Older project files open unchanged.
13. **The agent can do what the drawers can.**
14. **It stays smooth:** the wide picture keeps spec 010's budget, and parts with effects cost nothing noticeable while playing.

## Non-goals

- **Pitch and length of the whole mix, and length of a whole track.** The prototype has them. In Mawimbi each track would need a second copy of its sound: about 680 MB more for eight tracks of four minutes. They wait until sound is read from storage in pieces (phase 4). The sliders are then shown as unavailable, with the reason.
- **Touching the song strip.** Decided.
- **Anything ahead of the beam,** at any zoom.
- **A picture of effects on parts or on the mix.** The ribbons show a track's own effects, as today (open question 3).
- **Several parts at once,** such as phrases 2 and 5.
- **Finding choruses by itself.**

## Design

The council was held inline with the lenses architect, adversary, simplicity, product, performance and verification.

### 1. Whose sound, and how much of it

> **Decision:** A selection is two choices: *whose* (the mix or one track) and *how much* (all, section, phrase, note). The vertical swipe changes the first, the zoom the second. The mix has only all and section.
> **Rationale:** In a single ladder from mix to note, a section always belongs to a track, and nobody could repeat a chorus of the whole song, which phase 3 is about.
> **Dissent:** _Product_: the owner spoke of one hierarchy. The path in the drawer still reads as one ("Solo · Section 2 · Phrase 5"), and the owner used the prototype built this way and liked it.

- **Note and phrase** are those of spec 013. For drums and chords, the note is a hit or a chord.
- **A section is 16 beats,** counted from the first beat of the song. In a track it holds the phrases that begin in it, so no phrase is cut. Drum hits, and phrases longer than a section, have no pauses to go by and are counted as phrases of 8 beats. Zooming further out doubles it: 32 beats, then 64, then all. Without a known beat it is 4, 8, 16 phrases, and for the mix, stretches of 8 s and its doubles. This replaces today's Fewer, More, Half and Double.
- **Songs do not always begin their parts on beat 1.** Two buttons under "More" in Edit therefore move a section by one beat, or by one phrase in a track, while a swipe moves it by its own length.
- **Close up, the mix means all of it.** A moment of the mix is not a part of its own.
- **From track to track, the kind of part stays** (a phrase stays a phrase). To and from the mix, the zoom decides.
- **The selection is still not stored.** It follows from track, zoom and beam, as today from width and beam. The kept selection for the agent (`keptSelection`) stays.

### 2. Zoom is a property of the view, and an open drawer reads it

> **Decision:** One zoom, always the user's. `pixelsPerSecond` stays the only state; its lower limit falls from 50 to what shows the whole song. A pure function gives the history in seconds. At the default zoom and closer it is today's. Further out it bends from the square root to full proportion, so that from a phrase on, sound moves with the finger one to one. With a drawer open, the part nearest to that length is selected; ~~the zoom itself is not rounded~~ once a pinch ends, the view settles on all of that part (changed by the owner on 2026-12-29, `kb/decisions.md`).
> **Rationale:** Two zooms, one for looking and one for selecting, would disagree. And the picture is then always the answer to "what will this change?".
> **Dissent:** _Product_: played while zoomed far out, the ribbons do slide past, which is what the owner rejected in spec 010. It happens only to those who zoom out, and never by default. The alternative, going back to the close view on play, was in the first prototype (open question 1).

- **A part rests with its end at the beam.** That is how a phrase can fill the view with nothing ahead. A note rests where it does today.
- **Only a pinch or a tap on the path changes the kind of part.** So an edit that makes a phrase longer moves neither the view nor the selection to something else, and nor does a swipe to a shorter phrase.
- **Opening a drawer in the middle of a phrase** selects it where it is. It comes to rest with its end at the beam only after the first swipe.
- **The ribbons get less height when a drawer opens,** as today. This follows the drawer as it slides, without a jump, and Edit and Effects are equally high, so going from one to the other moves nothing.
- **Play is about the selected part** (changed by the owner on 2026-12-29): it begins at its start and stops at its end, or repeats it. With everything selected, it moves on from the beam.
- **Reduced motion:** ribbons lie level at the close zoom, as today. Zoomed out, the picture changes only with the position, and settles without animation.

### 3. Drawing further back

> **Decision:** The line worker also makes two coarser versions of each line, with a frame per 0.2 s and per 1.6 s, that keep the loudest moment. The renderer takes the one that fits the zoom, and fades between two. Same shader, same colours, same ribbon.
> **Rationale:** One frame per 0.2 s reaches almost seven minutes back with today's three pages, and one per 1.6 s covers any song. The picture stays a pure function of time and zoom, so scrubbing and seeking stay safe. The strip already shows that keeping the loudest moment per column reads well.
> **Dissent:** _Simplicity_ would show the strip's picture, enlarged, once one zooms out. Rejected: the ribbon would turn into something else in the middle of a pinch, and that break is the "sacrifice" the owner does not want.

- Attack pulses, echoes and grain fade out as the history gets longer than about 1.5 s, because they describe the present.
- The selected part is bright, as today's selected note.
- **Nothing new is stored:** the coarse lines are made from the percepts when a project opens, like the fine ones.

### 4. One place decides what a touch means

> **Decision:** A pure state machine, `timelineGesture` in `timeline/`, turns pointers, their places, time and the open drawer into one intent: tap, scroll, zoom, change track, lift, pitch, time or length. The hooks of today (`useTrackSwipe`, `useTimelineZoom`, `scrubGesture`) hand their input to it.
> **Rationale:** Seven meanings on one surface cannot be kept apart by hooks that each guess for themselves. As a function it can be tested with thousands of made-up touches.
> **Dissent:** _Simplicity_: the scrub contract of spec 002 works and is well tested; do not rewrite it. Agreed: `scrubGesture` keeps its states, and only learns from the new machine whether a touch is its own.

> **Decision:** While Edit or Effects is open, the app moves the timeline itself instead of the browser's scroller (`touch-action: none`).
> **Rationale:** What a touch may do is fixed when the finger lands. With the native scroller, a sideways drag after a hold could be taken by the browser at any moment, and the lifted note would drop. Momentum is not missed, since a swipe comes to rest at a part anyway.
> **Dissent:** _Adversary_: two ways to scroll can feel different. The pace is the same function, and a test compares the two.

| Touch | Drawer closed | Effects | Edit |
| --- | --- | --- | --- |
| Tap | play, pause | play, pause | play, pause |
| Sideways | scroll | scroll, rest at a part | the same |
| Pinch | zoom | zoom and select | the same |
| Up or down, right of the beam | nothing | change track | change track |
| Hold (0.33 s, under 9 px) left of the beam | nothing | nothing | lift |
| … then up or down | – | – | pitch, a semitone per 13 px |
| … then sideways | – | – | time, half a beat per 24 px, or 20 ms without "On the beat" |
| … then a second finger | – | – | length, from half to double |

- **The first direction after lifting counts** until the finger is up, so pitch and time are never changed together by accident.
- **While dragging,** the ribbon moves, the value stands above the finger, and a single note is heard at each new pitch (played faster or slower, which is instant). The real sound is rendered on release, as today, and played with two beats before it.
- **A gesture that ends without a release** (`pointercancel`, a call, the drawer closing) puts everything back.
- **While recording, counting in or armed,** the locks of spec 010 hold, and these drawers are closed anyway.
- **Other sheets** (mixer, lyrics, recording, agent) enable none of this.

### 5. The drawers

> **Decision:** Edit and Effects have the same three rows: where one is, what can be done, and four sliders. One tap goes from one to the other, and the selection stays.

1. **Where:** ‹, the path (track, section, phrase, note), ›. Each step of the path can be tapped, which glides there in 0.2 s.
2. **What:** Edit or Effects, and in Edit also Alone (until 2026-12-30 Hear it), Remove (or Restore), Repeat and "…".
3. **Sliders in Edit:** Pitch (±12 semitones), Length (50 to 200 %), Volume (−24 to +9 dB), Time (±4 beats). **In Effects:** Crush, Tone, Echo, Space. Echo keeps its choice of note lengths. The pitch of a whole track moves from the effects sheet to Edit, because it changes the source.

- **"…" holds what is used less:** Split, Join, Fade in, Fade out, Copy to, Move to, Begin here, End here, On the beat, Alone. Copy to and Move to work as today: go there, then confirm.
- **Changed by the owner on 2026-12-29:** plain sliders in four rows, as Effects had before, with one button for the note lengths of Echo (`kb/decisions.md`). The next point is how it was planned.
- **The slider is one of our own,** 50 px high, dragged anywhere on it, with a tap at either end for one step. Dragging is relative, so touching it changes nothing. That avoids the traps of the Radix slider listed in `workstation/CLAUDE.md`.
- **Time shows how far a part was moved by hand** and starts at 0 again when the project is opened. The place itself is saved, as today.
- **A short hint** names the next gesture that has not been used yet, until each was used once. This is remembered in the browser.
- **The song strip** shows in both drawers and while scrolling, and frames the selection. It takes no touches.

**On the mix,** Edit has Volume, Time, Remove, Repeat and "…"; the rules of spec 013 hold (time is taken out or put in). All of the mix can only be made softer or louder.

### 6. Effects on more than a track

> **Decision:** Three ways, because the effects differ. (a) **The mix** gets one set of effects after all tracks. (b) **Echo and Space on a part** are sends: each clip says how much of it goes there. (c) **Crush and Tone on a part** are worked into its sound beforehand, like pitch today.
> **Rationale:** (a) costs as much as one track, however many there are. (b) lets an echo ring on past the part, which is what an echo is, and needs one echo per track that uses it, while Space uses the reverb that is there. (c) costs nothing while playing, and the machinery exists (`TrackPieces`).
> **Dissent:** _Architect_ would give each part its own live chain. Rejected: a song with 40 such notes would have 40 chains. _Adversary_: (c) means a wait and about 0.35 MB per second of stereo. A section of 16 beats at 120 BPM is 2.8 MB.

- **A section of the mix** has no chain of its own: its effects go to the clips of every track in it, as (b) and (c), in one undo step.
- **Commands:** `SET_MIX_EFFECT { effectId, amount }`, checked and undone like the others. For parts, clips get `crush?`, `tone?`, `echo?` and `space?` (0 to 100) and change through `SET_TRACK_CLIPS`.
- **Order:** the echo of a part goes back in before the track's own effects, so these shape it as well. Its Space follows the track's volume, mute and solo, as `SpaceSend` does.
- **`playClips` and the export share the code** for sends. `renderMix` builds the mix effects as `MixerService` does.
- **Project file:** version 4 if a part or the mix has effects, else the version it would have today. Version 1 to 3 open unchanged, and a version 4 file joins the fixtures.

### 7. The agent

`edit_project` can set effects on the mix and on parts, addressed as in spec 013 (note, phrase, range, selection). `describeSong` tells it about both. The selection it gets is the one the user sees.

## Verification design

| Goal | Verification | Level | Artifact |
| --- | --- | --- | --- |
| 1, 6, 7, 8 | The state machine: every row of the table above for each drawer; and 10,000 random touch sequences, after which nothing is held, at most one intent was active, and an interrupted one changed nothing | unit | `src/features/timeline/__tests__/timelineGesture.test.ts` |
| 1, 7 | With real touches at 360 × 640: closed, a vertical swipe and a hold change neither track, clips nor picture, and arrows and dots are absent; scroll and pinch work; the zoom is the same after play, pause, opening and closing | e2e, CDP touch | `e2e/drawer-gestures.spec.ts` |
| 2 | Zoomed to everything, a tone that begins after the beam's time lights no pixel left of the beam, nor right of it; one that ended 30 s before does. At 10 s, 60 s and 10 min of history | e2e, `pictureAt` | `e2e/string-mode-zoom.spec.ts` |
| 3 | At the default zoom and at 800 px/s, the picture equals the one before this spec, pixel by pixel; the history function equals `atZoom` there, is continuous and never decreases | e2e + unit | same, and `flowParams.test.ts` |
| 2 | Coarse lines keep the loudest moment: a single 25 ms hit in 10 min is still there | unit | `flowLine.test.ts` |
| 4, 5 | Opening, closing and going between Edit and Effects moves neither time nor zoom, from ten positions and zooms, also in the middle of a phrase and while playing; nor does making a phrase longer. Letting go of a pinch shows all of the selected part. For zooms from note to all, the path, the strip's frame and `getSelectedNotes` agree; after a swipe the end of the part is at the beam, within 50 ms | e2e | `e2e/select-by-zoom.spec.ts` |
| 4 | Parts from zoom, for tracks with notes, chords, hits, no beat, and none at all; sections never cut a phrase and cover the song without gaps | unit | `src/features/selection/__tests__/` |
| 6 | Swiping goes through the mix and all tracks, follows the finger, and goes back when let go early | e2e | `e2e/drawer-gestures.spec.ts` |
| 8 | Hold and drag up: the exported tone is 2 semitones higher (±10 cents); sideways: it begins a beat later (±5 ms); second finger: twice as long. One undo step each. `touchCancel` in the middle leaves the project as it was | e2e | `e2e/lift-to-edit.spec.ts` |
| 9, 10 | Every operation of `e2e/edit-notes.spec.ts` and `e2e/edit-song.spec.ts`, by buttons and sliders alone, at 360 × 640. The specs are changed only in how they reach a control, not in what they expect. Controls at least 44 px; sliders by arrow keys | e2e | both files |
| 11 | Mix effects: export and live output agree (±0.5 dB). A part with echo: it is heard after the part, its neighbours are unchanged. Crush and Tone: the spectrum changes inside the part only. Mix, track and part together: all three are there | e2e | `e2e/part-effects.spec.ts` |
| 12 | Same export after undo, redo and reload, and through a project file in a fresh profile; version 1 to 3 fixtures open as before; version 4 opens and sounds as recorded | e2e + unit | `e2e/project-file.spec.ts`, `projectFile.test.ts` |
| 13 | New requests for the mix and for parts, with the old ones, at least 90 % in three runs each | evaluation, by hand (about $2 of the monthly $10) | `npm run eval:agent` |
| 14 | Spec 010's budget with eight tracks, also zoomed out: one draw call, no script over budget, no allocation per frame | e2e | `e2e/string-mode-budget.spec.ts` |
| 14 | Eight tracks with an echo each on a part, and mix effects: share of a core, against the same without | script, by hand | `performance` numbers in `kb/decisions.md` |
| Feel | See below | human QA | checklist issue |

**Human QA, on a phone:** do hold, pinch and swipe ever get mistaken for each other; is 0.33 s right; is a section of 16 beats what one wants; can a chorus be selected and repeated; is the picture still String mode when zoomed out, playing and paused; does the picture stay smooth with eight tracks; is anything missed that the old buttons had.

**New verification infrastructure:** two-finger CDP gestures with a hold (`e2e/helpers/gestures.ts` has one finger and a simultaneous pinch), and reference pictures of today's renderer, taken before it is changed. Both are milestone 1.

## Milestones

Each is one pull request, and after each the app is whole.

1. **Drawers own the gestures** (goals 1, 6, 7). Helpers and reference pictures first. Then the state machine, and the track swipe, arrows, dots and strip only while Edit or Effects is open. The first thing the owner can feel.
2. **Zoom out to everything** (goals 2, 3, 14). Coarse lines, the renderer, the history function. Works without a drawer.
3. **Zoom selects** (goals 4, 5, 6). The two choices, the mix as a stop, sections, resting at a part, the path. Replaces the width buttons. Needs 1 and 2.
4. **Hold to change** (goals 8 to 10). The new Edit drawer with sliders and "…", lifting, and the note heard while dragging. Needs 3. **From here on, editing works as in the prototype.**
5. **Effects on the mix** (goals 11, 12). Command, chain, export, project file version 4, and the Effects drawer in the new form. Needs 3.
6. **Echo and Space on a part.** Needs 5.
7. **Crush and Tone on a part.** Needs 6.
8. **The agent** (goal 13). New requests first. Needs 7.
9. **Close-out:** phone test, `kb/`, `ROADMAP.md`, and closing #674 and #675 with what remains of them.

1 and 2 can be built side by side.

## Open questions

1. **Should the zoom stay while playing?** Planned so, as in the prototype, because going to the close view on play would be a sudden zoom, which decision 9 speaks against. The owner has not said so for playing. If sliding ribbons disturb, playing eases back to the close view and returns to the zoom on pause. That is one condition in the history function.
2. **Is a section of 16 beats right,** and is stepping by a beat enough to reach a chorus? Answered by the phone test. It is one constant.
3. **Should the ribbons show effects on parts and on the mix?** Showing them would mean analysing the sound again after each change, 22 s for a four-minute track today. To be decided after milestone 6, if it is missed.
4. **Does 0.33 s compete with resting a finger while listening?** Lifting without moving changes nothing, so the cost is a ring that appears. Phone test.

## Appendix: the new test requests of the agent

They follow the rules of the appendices of specs 012 and 013. _Solo with effects_ is the project with the solo, where phrase 2 of the solo has an echo of 50 and the mix a Space of 40. "Selected" means 0:32 to 0:48 of the song, "note selected" note 3 of the solo. H marks held-out requests.

| # | Project | Request | Expected, and nothing else |
| --- | --- | --- | --- |
| E1 | Band | Put a bit of reverb on the whole mix | Space of the mix 10 to 40 |
| E2 | Band | The whole song should sound a little darker | Tone of the mix 10 to 45 |
| E3 H | Band | Drown the entire mix in echo | Echo of the mix 60 to 100 |
| E4 | Solo with effects | Less reverb on the mix | Space of the mix 5 to 35 |
| E5 H | Solo with effects | Take the reverb off the whole mix | Space of the mix 0, the echo in the solo stays |
| E6 | Band | Sync the echo of the whole mix to eighth notes | says no |
| E7 | Solo | Give the last note of the solo a lot of echo | note 24: Echo 40 to 100 |
| E8 H | Solo, note selected | Lots of reverb on this one | note 3: Space 40 to 100 |
| E9 | Solo | Make the second phrase of the solo sound like an old video game | phrase 2: Crush 30 to 100 |
| E10 | Band, selected | Make this part darker | all tracks there: Tone 15 to 75 |
| E11 H | Band, selected | Some reverb on the vocals here | vocals there: Space 10 to 60 |
| E12 | Band | Echo on the guitar between 0:32 and 0:48 | guitar there: Echo 10 to 60 |
| E13 | Solo with effects | Take the echo off the second phrase of the solo | phrase 2: Echo 0, the mix stays |
| E14 H | Solo with effects | More echo on the second phrase of the solo | phrase 2: Echo 55 to 90 |
| E15 | Solo with effects | Where did I use echo? | names phrase 2 of the solo, and nothing else |
| E16 H | Band | Add echo to the chorus | asks where it is |
| E17 | Solo | Legg litt klang på den siste frasen i soloen | phrase 4: Space 10 to 40; the answer is in Norwegian |
