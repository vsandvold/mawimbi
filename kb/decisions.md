# Decisions

Architectural decisions with rationale and provenance, newest first. Entry format: date, decision, why, source. When a decision is reversed, mark the old entry **Superseded** with a pointer — don't delete it; the rationale trail is the point.

**Hygiene note:** this file is past the KB's ~150-line guideline (`kb/INDEX.md`) — due a split (e.g. by year, or into `decisions.md` + `decisions-archive.md`) in a future `/harness-audit` or dedicated session, not blocking here.

## 2026-12-31 — A voice keeps its formants when its pitch changes, other tracks do not

**Decision:** The pitch of a vocal track, and of its parts, is shifted with the formant compensation of signalsmith-stretch, with 150 Hz as the pitch it is told to expect, and then brought back to the level it had. All other tracks are shifted as before. Which one it is follows from the instrument of the track, so correcting the instrument renders it again.
**Why:** Without it, a voice shifted up sounds like a smaller singer. Melodyne keeps the formants as well.
**Measured** (eight singers of vocadito, 2 and 5 semitones both ways; how far the spectral envelope strays from the original): 4.5 to 12.9 dB before, 2.2 to 3.5 dB now, for about 10 % more time.

- **Not for other instruments.** For a bass it was worse 3 semitones up, drums gained nearly nothing, and chords lost up to 6 dB in places.
- **Not with the library's own pitch tracking** (`formantBaseHz: 0`): one of the eight singers dropped by more than 4 dB in up to 13 % of the time. With 100 Hz another did, with 150 Hz none in more than 1 %. Higher values keep less of the voice.

**Not checked by ear by the owner yet.** A voice that was taken for another instrument (5 of 40 in the test recordings) is shifted as before until the user corrects its instrument.
**Source:** the owner's answer to the comparison with Melodyne, thread "Keep voices natural when pitch-shifted".

## 2026-12-31 — Musical editing by default, asked for by voice, comes before more of a DAW

**Decision (the owner):** Edits snap to beat, tempo, scale and harmony by default, and one asks for musical results, above all by speaking to the agent. Complex interactions in the interface are postponed. The owner's examples: change the second chord from A major to A minor, add a jungle beat, repeat the last chorus, add vibrato to the last note of every vocal phrase.
**Why:** It suits both the picture and the agent, and makes it easy to do the right thing musically. It follows from the comparison with Melodyne, where one asks for "in tune" and the app works out the rest.
**Chosen while planning, not confirmed by the owner:**

- **"AI voice interface" is read as speaking,** on top of today's chat, which stays.
- **The song map comes first** (bars, key, chords, sections). Three of the four examples cannot be done without it, and the app has none of it today.
- **Takes, files and punch-in move back,** from phase 4 to 7.
- **Writing new notes is now in scope,** which spec 013 ruled out. New parts are notes that Mawimbi plays, not generated audio.
- **One note inside a recorded chord still cannot be changed.** It is hard, and [US8022286](https://patents.google.com/patent/US8022286B2/en) is listed as active until 2029-06-15. Taking the chord from elsewhere, or playing the part again, come instead.
  **Source:** the owner in the thread "Rebuild the plan around musical editing"; `ROADMAP.md`.

## 2026-12-30 — In Edit, a button chooses what a drag changes

**Decision (the owner):** Press, hold and drag is the only gesture that edits. Buttons in the panel choose what it changes: volume, pitch, place, length, a fade in or out, or a copy. The pinch on a held part is gone. Up and right are the same, and so are down and left, for all of them. There is one slider, for the chosen button. Delete is a tap. Clone is a drag that leaves a copy in the same track; a copy to a new track would be another feature. Replaces decision 6 of spec 014.
**Why:** The drag mimics a slider on the part itself. What it does is no longer decided by the first pixels of a movement, at the price of a tap in the panel.
**Chosen while building, not confirmed by the owner:**

- **Copy and Paste replace Copy to, Move to and Repeat.** Paste goes right after the selected phrase or section, so tapping it again repeats. A part of a track can be pasted only there, because a clip plays its own recording.
- **Volume has a button** although the owner did not list it, or it could no longer be changed.
- **The direction in which a drag begins, along or across, counts until the finger lifts,** so that a slanted drag does not work against itself.
- **A fade-out gets longer to the right,** like everything else that grows, although its beginning then moves to the left.
- **More holds only what applies to the kind of part,** at most three buttons.
  **Source:** the owner in the project chat and the thread "Simplify edit gestures to drag"; `specs/016-one-gesture-to-edit.md`.

## 2026-12-30 — What was worked out is stored with the project, also in its file

**Decision:** A project file holds picture, notes, rhythm and lyrics of each track. The browser also keeps what was rendered at another pitch or length, in a cache that is deleted first when storage is full. Three tracks are decoded at a time on opening.
**Why:** The owner wants projects to resume quickly. Before, a file held only the sound (spec 012, decision 7), so every opening analysed all tracks again, and lyrics were lost. With four tracks of 30 s, the picture was whole after 24 s, now after 7 s, one of them being rendered at another pitch. The notes took about 40 s more for each track, and are now there at once (desktop, software graphics). Eight tracks of four minutes, two of them shifted, took 9.5 s until all were heard when opened again, now about 4 s.
**Rendered sound is not in the file:** 40 MB for four minutes of stereo, beside a recording of 4 to 10 MB. It is rendered once after opening and then kept.
**Stored with 16 bits:** half the room, and what is lost is about 96 dB below the sound.
**What it costs:** the file of eight long tracks grew from 22.4 to 25.8 MB.
**Source:** Owner in the project chat, 2026-12-30. Tests: `e2e/quick-resume.spec.ts`.

## 2026-12-30 — The background scrolls from track to track, and the timeline follows the panel

**Decision (the owner):** A swipe right of the beam scrolls the tinted background up or down, a page for each track. The order is that of the mixer, newest at the top, with the mix above all. The icon and its arrows are midway between the top of the screen and the top of a panel at its usual height. The timeline stretches along while a panel opens, closes or is dragged. Undo and Redo are in the panels only. Beside the rows of the mixer, 40 px at the right are free for scrolling.
**How the background moves:** The pages are plain elements (`TrackTint`) moved by a transform, and the canvas over them blends with them (`mix-blend-mode`: `screen` in the dark theme, `multiply` on paper), which is the same sum that the renderer does. Only while there is a tint, so playing without a drawer costs what it did.
**How the timeline follows:** It gets its new height at once and is stretched from the old one by a transform (`shared/bottomSheet/panelMotion.ts`), so the canvas has one new size and not one for each frame. The transport buttons stay anchored to the bottom, which the owner found more reliable than a transform, and have a transform only on their way. For these 0.25 s, ribbons are thicker or thinner than they will be.
**Chosen while building, not confirmed by the owner:**

- **The background follows the finger pixel by pixel** and goes the rest of the way when it is let go. A swipe still changes the track after a quarter of the picture's height, or with a flick.
- **On a screen up to 620 px high,** the icon stays above the transport buttons, which it would touch in the middle.
- **A project without tracks** has only the panel Recording, so a removed upload is redone there.
  **Source:** the owner in the project thread "Refine track swiping and panel motion".

## 2026-12-30 — Lyrics are found without a tap, and several voices take turns

**Decision (the owner):** The lyrics of a track are transcribed as soon as it is known to be vocal. Those of several vocal tracks are one text, line for line, in the order in which the lines begin. With more than one voice, each line has the colour of its track in front.
**What was wrong before:** Whisper hears 30 s at a time and the rest was dropped, so only the beginning of a song had lyrics. And every language was taken for English. Neither showed in a test, because none runs the model.
**How:** The worker finds the parts where somebody sings (at most 29 s, cut at the quietest point), asks the model for the language of the three longest, and then hears one part after the other. What is found so far is shown. A recording holds the queue between two parts. A line is what Whisper puts between two of its time marks. Pauses alone gave lines of 20 words, because singers hold the last word until the next line.
**Gone:** The way out to the main thread when the worker failed. Whisper there would freeze the page for minutes, now without anybody having asked for it.
**Measured** (desktop, one thread, two at once): 129 s for a French song of 209 s. Its language and an English one's were found, also with a band around the voice. The words of a sung text are often wrong: whisper-base is a small model, made for speech.
**Costs:** The first vocal track downloads 77 MB.
**Source:** Owner in the project chat, 2026-12-30.

## 2026-12-30 — A fade is a curve: of a part before the effects, of a track or the mix after them

**Decision (the owner):** Fades are stored as ramps on a setting (`Curves`, spec 015), not as clips in steps. `partVolume` is for a note, phrase or section, and sits before the effects of its track. `volume` is for a whole track or the mix, and sits after them. A fade inside a part that is moved goes along, a longer one stays and gets shorter or longer with the song.
**Why before the effects:** Calculated for an echo of 0.3 s: a fade of one phrase after the effects pulls the echoes of the phrase before it down by 17 dB, and its own echo comes back 9 dB louder once it is over. Before the effects, the phrase rings out, as a note with a release does. A fade of a whole track or of the song is meant to end in silence, so it takes the echo with it.
**ADSR:** The owner asked how this relates to the envelopes of synthesized notes. An ADSR belongs to an instrument and is the same for each of its notes. A ramp belongs to one place in the song. Both sit before the effects, and they multiply.
**Why ramps and not points:** each is what somebody asked for, so it can be found again and taken away exactly. With points, two fades that overlap melt into one line.
**What it cost:** 100 fades in each of eight tracks and in the mix leave the budgets of `edit-budget.spec.ts` and `string-mode-budget.spec.ts` where they were.
**Source:** Owner in the project thread, 2026-12-30.

## 2026-12-30 — What an edit costs is tested, on a song that was edited a lot

**Decision:** The functions of `arrange/` have a growth test: four times as many clips and notes may take at most eight times as long. `e2e/edit-budget.spec.ts` opens the panels and moves the sliders on eight tracks with 1,000 clips and 1,200 notes each, and has a limit for each action. Slow taps and drags are logged for the log overlay. The rules are in CLAUDE.md, the background in `kb/performance.md`.
**Why:** PR #733 fixed panels that took seconds, and no test had more than a few clips. 25 of the 72 cases of the growth test failed on the code of that day. Most went through `getCut`, which searched all notes for the same cut again for each clip, at every step of the slider Time.
**Checked:** The old and the new functions gave the same on 2,500 random songs. One step of Time went from 5.0 to 1.2 s in the new test (desktop, CPU slowed six times).
**Not reached:** The goals are 50 ms for a step and 200 ms for a tap. The limits only keep it from getting worse.
**Source:** Owner in the project thread, 2026-12-30.

## 2026-12-30 — A fade in steps cuts at half decibels, not at every note

**Superseded** the same day: a fade is a curve (above).

**Decision:** A fade over several clips cuts a track where the level has changed by 0.5 dB, at a note if there is one (`getStepCuts`). The places depend on the span and the notes only, so a fade in and a fade out over the same span share their pieces, and each can be switched off.
**Why:** It cut every 0.25 s and at every note. "Fade in" on a mix that had any cut made about 1,000 clips of each track of a four-minute song. Copying that reached the limit of 2,000 clips, and Edit took 47 s to open (desktop, CPU slowed six times). Now it is about 55 clips.
**Known limit:** Where a track already has cuts in the first eighth of the fade, the softest pieces stop at -24 dB, and switching the fade off does not bring back their exact volume. Undo does.
**Also measured:** With eight tracks and 600 notes each, opening Edit took 4.2 s on an unedited song, most of it for finding the notes of all tracks again. `getEvents` and `getPart` now keep the last result of each recording, and what compares clips with notes goes through `createOverlapFinder`. First opening 1.7 s, later ones 0.7 s. Opening and closing 26 times leaves no nodes or listeners behind.
**Source:** Owner's report in the project thread, 2026-12-30.

## 2026-12-30 — In the light theme, the picture is ink on paper

**Decision (the owner):** The timeline is white in the light theme, and both themes stay in sync: one picture, drawn once. This replaces spec 010, decision 8, by which the stage was dark in both.
**How:** The shader works out light as before. Its last lines turn the strength of that light into an amount of ink in the hue of the track, and white light into deeper ink. Blending multiplies instead of adding (`screen` is the same formula without the light), so the order of tracks still does not matter. The curve (strength to the power 1.6) was chosen by measuring in OKLab: of six, it had the highest correlation between the two pictures (0.985) and nearly the same area. The strongest parts still come out wider, by about a quarter to 40 %, because a saturated ink leaves the ground sooner than light does.
**Rejected:** Inverting the picture. It is just as much in sync, but the colours turn pale, yellow turns brown and strong sound turns black. A look tuned for paper alone was the prettiest to begin with, but wider and stronger than the dark one, and every later change would have had to be made twice.
**Source:** Owner in the project thread, 2026-12-30.

## 2026-12-30 — Colours that can be read in both themes

**Decision:** The rules are in CLAUDE.md, "How colour is used". They came out of a review of every page and panel in both themes, for which contrast was measured. Dark stays the default.
**What was wrong:** In the light theme, the number of the count-in was black on the dark picture, the current word of the lyrics had a contrast of 1.15 to 1.4 in yellow, green and teal, and buttons 1.09 to their panel. In the dark one, the red icon had 1.84. `dark:` classes followed the phone, because Tailwind 4 does so unless told otherwise. The light theme began with a black flash.
**Ink on a row of the mixer:** The owner wants it to change with the volume, because the colour of the row fades with it, and the other way round in the light theme. Chosen by contrast, it changes at about half volume for teal, green and yellow in the dark theme, as it did before, later for pink, and never for blue. A full reversal in the light theme would put white on yellow, at 1.2. So there it is black, except on a loud blue track.
**The current word:** The owner wants it in the colour of the track. Compared were a pale fill of that colour (as hard to read as before), an outline around the letters (reads as a cartoon), and a black or white ground, with and without a border. The ground with the border was the only one that stood out in all five colours and both themes.
**Source:** Owner in the project thread, 2026-12-30; the choices were the agent's ("your best judgement").

## 2026-12-30 — Our own instrument icons, and Lucide for everything else

**Decision:** The instruments are filled silhouettes that we drew (`src/icons/`), on a grid of 24. Controls are outlines from Lucide. So an instrument never looks like a button, and it can be read at 24 px and on any track colour. The icon of the mixer was the last one from Ant Design, and is Lucide's now.
**Why drawn:** We compared the 300 sets that Iconify collects. Most have no bass, brass or woodwind. Those that do are outlines, or differ from icon to icon. The nearest filled one, Game Icons, requires attribution (CC BY 3.0) and is too detailed for this size. Our own belong to the project.
**Why Lucide stays:** Phosphor and Tabler have even fewer instruments, and Phosphor's React package has had no release since May 2025. Lucide has all the controls that we use, under the ISC license, and is released often.
**Guitar and bass are headstocks,** with six and four tuning pegs. As whole instruments they looked the same at this size, and like the violin.
**The fault before:** The old icons were drawn as outlines, but `.custom-icon > svg` set `fill`, which wins over the attribute in the file. So they were shown as blobs. The rule is gone, and each file says itself what is filled.
**Source:** Owner's request in the project thread, 2026-12-30; the choice was the agent's.

## 2026-12-30 — Room around everything, measured on Songsterr

**Decision (the owner):** Sizes and distances follow the Android app of Songsterr, from screenshots: 16 px to the edge of the screen, tiles 48 px high, rows of a list 60 px with 8 px between them, sliders in rows of 44 px (26 before), panels with round corners of 24 px. Not its colours, nor its layout. The distances are in `index.css`.
**The swipe bar:** `viewport-fit=cover` lets the page reach below Android's swipe bar. The toolbar had a padding for it inside a fixed height, so it never moved. Toolbar and panels are now lifted by `--screen-bottom`, and their colour goes on to the edge. In full screen, the system reports 0, so 24 px are kept there on touch screens.
**Mute and solo:** The mixer's button is the shared one, as `tinted`: a light shade of the row, and filled as every other button while it is on. It had only a border at first, because a filling did not fit into rows without any space (the owner, the same day: is the border still needed?). White in the dark theme and black in the light one can be told from "off" on all five colours of tracks, at any volume. The row sets `--ink`, `--primary`, `--muted` and `--thumb`, and what is in it takes its colours from there.
**The price:** A panel takes 8 px more of the picture, and the space of the swipe bar.
**Source:** Owner in the project thread, 2026-12-30.

## 2026-12-30 — Panels are on Base UI's drawer (a trial)

**Decision:** `shared/bottomSheet/` was the last panel code of our own. Dragging, snapping, the quick swipe that closes, Escape and focus now come from `Drawer` in `@base-ui/react`. The owner approved a trial, so whether it stays is for them to judge on a phone.
**Why not the others:** Radix has no drawer. Vaul, the best known one, has had no release since December 2024.
**What stays ours:** Heights and header. The library moves the panel, and we make only the part in view the panel's height, so that its content can be scrolled to the end. The same height is told to the timeline.
**Set on purpose:** Not modal, because the timeline is used beside it. Only the header drags it, because sliders and tracks in it are dragged themselves. The focus moves into it only if a key opened it.
**Not moved:** The toolbar, which is pulled up to a second row, still uses `useBottomSheetDrag`.
**Source:** Owner in the project chat, 2026-12-30.

## 2026-12-30 — One button, one look for "on", one name for each thing

**Decision (the owner):** After a pass through the whole interface, what differed without a reason is made the same. All buttons are `shared/ui/button`, 44 px, at 40 % opacity when disabled, and filled in the colour of the text while they are switched on (`aria-pressed`) or have something open (`aria-expanded`).
**Exceptions:** The echo button is as low as the row of its slider.
**Icons:** Headphones are for hearing one track only (solo, Alone), an ear for hearing oneself, a pen for Edit, captions for Lyrics. The note is an unknown instrument and nothing else.
**Names:** "Whole mix", not "Whole song". "New project" everywhere. A toolbar button has the title of its panel.
**"Hear it" is removed.** Two play buttons in one panel did nearly the same. "Hear this track alone" took its place in Edit, for a track only, and Play and every edit follow it until it is switched off or Edit is closed.
**The toolbar is `inert` while a panel covers it.** Tab used to reach it.
**The zoom buttons, which only a mouse gets, are at the left.** At 44 px they were on top of the track buttons in a narrow window.
**Source:** Owner in the project chat, 2026-12-30.

## 2026-12-29 — The mix is at the top of what one swipes through

**Decision (the owner):** Right of the beam, the whole mix is at the top, then the oldest track, and the newest is at the bottom. The lower button goes on from the mix to the first track, as a finger that moves up does. The swipe itself did not change.
**Good to know:** The mixer lists the tracks the other way round, newest first.
**Low screens:** The song strip ends at the beam where the screen is up to 600 px high, because the buttons need the space right of it.
**Source:** Owner in the project chat, 2026-12-29.

## 2026-12-29 — All messages are the same

**Decision (the owner):** Every message shows at the bottom, near what one touches, has a close button and can be swiped away to either side. This is set once, in `shared/ui/sonner.tsx`. Covering something there is fine, because a message closes by itself after 4 s.
**Exceptions:** A warning that must be read stays until it is closed (`isLasting`), and a message about work in progress until the work is done. Sonner gives the latter neither a close button nor a swipe.
**Source:** Owner in the project chat, 2026-12-29.

## 2026-12-29 — A pinch settles on the whole selected part

**Decision (the owner):** With Edit or Effects open, the zoom snaps to show the entire selected part once a pinch ends. Before, it stayed where the fingers left it (spec 014, decision 2). Without a panel, it still does.
**Chosen while building, not confirmed by the owner:**

- **The part fills the width from the left end to the beam,** with its end at the beam, because nothing is drawn ahead of it. Zoom and position go there together in 0.2 s (`useZoomSettle`).
- **With everything selected, the beam goes to the end of the song or track,** the only place where all of it shows. Play then starts from the beginning, and an edit is heard from there.
- **A note rests at its end as well once the zoom has settled on it,** also after a swipe. A hit still rests where it sounds, because one does not see it afterwards.
- **While playing, only the zoom settles.** The position is that of the music.
- **A pinch on the mix never means "all of it, close up" any more,** because letting go would zoom out to the whole song. It leads to a section. A panel that opens on a close view of the mix still means all of it, unless a section was selected in that very view, and moves nothing.
- **Ctrl and wheel, or a trackpad, settle 0.3 s after the last movement.** The zoom buttons do not, nor does a swipe to a longer or shorter part.
  **How:** The kind of part that was settled on keeps the zoom it was given (`settleExtent`), or a long note would become a phrase with the next touch. `settleZoom` is the one way to zoom that selects nothing.
  **Source:** the owner in the project chat; thread "Snap zoom to the selected part".

## 2026-12-29 — Interactive elements are native or from a library, not our own

**Decision:** The owner prefers native HTML or third-party components for interactive elements, whenever reasonably practical. All sliders are therefore one component on Radix (`shared/ui/slider.tsx`), a wrapper that lets the base be replaced later: nothing of Radix is in its props or in the code that uses it. The hand-written `DrawerSlider` is only a row with a name.
**Why:** Ours lacked Home, End, Page Up, Page Down and right-to-left. What Radix has no part for is added around it: the value above the thumb, the way back after an interrupted drag, the reason of a disabled slider, and Length, which has steps of 1 % below the recorded length and 2 % above, so that it is in the middle of an even scale. `<input type="range">` was not chosen, because it cannot be filled from the middle and looks different in each browser. Not tried with a screen reader.
**Source:** Owner in the project chat, 2026-12-29.

## 2026-12-29 — Play is about the selected part while Edit or Effects is open

**Decision (the owner):** With Edit or Effects open, Play goes back to the start of the selected part, and can repeat it. Before, it went on from the beam (spec 014, decision 2).
**Chosen while building, not confirmed by the owner:**

- **Without the loop, it stops at the end of the part,** where the beam rests anyway, so the same part is still selected.
- **With the whole track or the whole mix selected, Play goes on from the beam.** Going back to the beginning after each pause would lose one's place, and Rewind does that already.
- **The loop is a button in the group with Play,** there only while one of the panels is open, and off at first. It can be switched while playing.
- **What is selected is what repeats,** also after a pinch, a swipe or a change of track. Edits do not interrupt it. When the panel closes, the song plays on.
- **A phrase or section of a track repeats in whole beats,** with the pause after it up to a full bar, or up to where the next one begins. Otherwise it would come back out of time.
- **"Hear it" is gone (2026-12-30):** Play does it. Only what plays by itself after an edit still has two beats before and one after.

**How:** Tone's transport loops, which is exact to a few ms. A timer that seeks would be late by a different amount each time. `TrackPlayer` listens to `loopStart`, `PlaybackService` keeps the times right for what is drawn, and `usePartPlayback` says what repeats.
**Source:** the owner in the project thread "Play and loop the selected part".

## 2026-12-29 — Every panel has the same header, and nothing but it

**Decision:** All panels are `shared/bottomSheet/BottomSheet`, whose header is the title, undo, redo and close. It takes a string and no other content. All have the heights that Mixer and Lyrics had (280 px, 160 px on a screen up to 480 px high, up to 85 % of the screen), so a panel has no height of its own any more. What is selected in Edit and Effects stands in the timeline, beside the transport buttons (`EditStatus`, through a slot in `ToolbarBottomSheet`). The track is named only by its icon and colour. A slider that cannot be used stays, disabled, and says why in a message when one tries to drag it.
**Why:** The owner asked for each of these. All messages show at the bottom, also those about a slider there (owner, 2026-12-29 23:51 UTC). While recording, the header's buttons are disabled instead of gone, so that it looks the same everywhere.
**Source:** Owner in the project chat, 2026-12-29.

## 2026-12-29 — Edit and Effects are two panels, and the mix comes first

**Decision (the owner):** The row that chose between the mix or track and a part of it, and the switch between Edit and Effects, are gone. Edit and Effects are two panels, each opened from the toolbar and closed like the mixer and the lyrics. The whole mix is the first stop of the swipe right of the beam, and what a project opens with.
**What follows from it:** What is selected is chosen only by gestures: the zoom for how much, a swipe sideways for which part, a swipe up or down for whose. For those who cannot swipe, the zoom buttons and the buttons above and below the track icon do the first and the last. The head of the panel says all of it: "Edit · Guitar", and under it "Section 2 · 16 beats".
**Moved:** the arrows could make sections begin a beat, or a phrase, earlier or later. The owner agreed to keep this under "More" in Edit: "Section earlier" and "Section later". They change what is selected and nothing one hears, so they are no undo step. In a track they take the place of "Begin here" and "End here", which are only for a whole track.
**Chosen while building, not confirmed by the owner:**

- **The kind of part stays from one panel to the other** because both open on what the picture shows. They no longer hand anything over (`PartBottomSheet` has a `key`), and what was begun in one ends with it.
- **Effects is lower than Edit,** 118 against 168 px, because it has no buttons. That leaves more of the picture.
- **While something is to be placed** ("Copy to"), two arrows for a beat back and forth take the place of the buttons, because a finger is too rough for that when zoomed out.
- **A track that is added does not take one away from the mix.** Whoever is at a track goes to the new one, as before.
- **The zoom buttons are above the play button** (at the left since 2026-12-30). They were outside of the window, which nobody noticed as long as the row did the same.
- **Zoomed out to the whole song, everything is selected.** In a short track with a single phrase, it was the phrase, and only the row led to the track.
  **Source:** the owner in the project thread "Separate Edit and Effects panels".

## 2026-12-29 — The background shows which track is selected

**Decision (the owner):** While Edit or Effects is open, the timeline has a slightly tinted background in the colour of the selected track. Right of the beam it is tinted more, with the icon of the track in the middle. The dots that were there are gone. The two buttons for the next track were gone as well for some hours, and are back above and below the icon.
**Chosen while building, not confirmed by the owner:**

- **The tint is there as long as the drawer is open,** whatever part of the track is selected, because a swipe can change the track all that time.
- **Every track is tinted equally strongly:** only the hue is the track's, not how light its colour is (`TrackTint`).
- **The whole mix is grey,** with the icon of a sound wave. It has no colour.
- **The tint goes along with the finger** (it scrolls since 2026-12-30), and fades in and out in 0.24 s. The icon changes when the finger lets go.
- **A swipe can begin on a button** and is then no tap on it.
- **On a phone held sideways,** the buttons are beside the icon, because there is no height for them above and below it.
  **Source:** the owner in the project thread "Tint timeline in selected track's color".

## 2026-12-29 — Plain sliders in Edit and Effects again

**Decision (the owner):** The sliders of both drawers look and act as those of Effects did before #712: a name, a thin line and a round thumb, four rows below each other. Pitch, Length and Time begin in the middle. The four buttons for the note lengths of Echo are one button in the row of Echo, which goes to the next one with each tap.
**Why:** the 50 px high fields with a step at either end, which replaced them for a day, were felt as step buttons and not as sliders.
**Chosen while building, not confirmed by the owner:**

- **Superseded** (see "Interactive elements are native or from a library", 2026-12-29): **`DrawerSlider` stays our own** and only looks like the Radix one. It can say that a drag was interrupted, begin in the middle, and have twice as long as far from the middle as half as long.
- **A touch beside the thumb brings it there,** as before. The thumb itself can be held without changing anything. An arrow key is the smallest step: 1, or 5 % of length.
- **A row is 26 px high,** as it was, below the 44 px that spec 014 asked for (goal 9). All of the row can be touched. So the drawers are as high as they were, and the picture keeps its place.
- **Volume in Edit has the same slider.** Its 0 dB is not in the middle, because it goes from −24 to +9 dB.
- **The delay button begins with 0.25 s,** the fixed delay without a note length. The mix has no such button, because it has no tempo of its own.
  **Source:** the owner in the project thread "Bring back effect and edit sliders".

## 2026-12-29 — The agent sets effects by amount, on the mix, a track or a part

**Decision:** `set_effect` takes `"song"` as the track for the whole mix (`SET_MIX_EFFECT`). A new edit, `set_part_effect`, is for notes, a phrase, a time or the selection, of one track or of all (spec 014, step 8). The agent sees the effects of the mix with the song, and those of parts as `partEffects`, by seconds and by note number.
**Chosen while building, not confirmed by the owner:**

- **The amount is what all of the part gets,** whatever its notes had (`setEffect`). The slider in the drawer adds the same to each (`changeEffect`), because it shows only the highest. "A bit of echo on this phrase" has to reach also the notes without any.
- **"The whole song" means the effects of the mix,** not those of every track. The same goes for "the mix".
- **A whole track or the whole song as a part is refused,** with a pointer to `set_effect`. Otherwise the same words could end in two different places, and the drawer would show only one.
- **Asked where a part is, the agent now tells to zoom to it with Edit open.** It still spoke of the edit sheet's selection.
  **Measured:** 82 requests, 17 of them new, three runs each on Opus 5.6 at medium effort: all passed, held-out ones included. A request costs 1.1 cents on average, before 0.9.
  **Source:** `specs/014-editing-by-touch.md` (decision 7), issue #704.

## 2026-12-29 — Crush and Tone of a part are worked into its sound beforehand

**Decision:** A clip can have `crush` and `tone`, 0 to 100 (spec 014, step 7). `TrackPieces` renders such a part with the same nodes and maps as the track's effects, starting 0.05 s early so that the filter has settled. In a test, the part comes out as it does with the same amounts on the whole track, within the rounding of a 16-bit file.
**Chosen while building, not confirmed by the owner:**

- **A part without a pitch or length of its own is cut from the track as it sounds,** at the pitch of the track. So it is shifted once, together with its neighbours.
- **Parts that follow each other with the same amounts are rendered as one,** so a section is one piece per track and not one per note.
- **A lot of Crush makes a part louder,** as it does a whole track: Tone's mix of dry and wet is made for sounds that differ. 90 of 100 gave a steady tone 2.6 dB.
- **The change is heard after letting go,** like echo and space of a part. The drawer says "changing…" until then.
- **The project file stays version 4,** as for echo and space.
  **What it costs:** nothing while playing, and about 0.35 MB per second of stereo. Measured in desktop Chromium, stereo, both effects: 12 ms for 0.3 s, 70 ms for 8 s, 1 s for two minutes. 400 renders in a row stayed equally fast, so a crusher does not have the trouble of the pitch library (`tracks/CLAUDE.md`). Not measured on a phone.
  **Source:** `specs/014-editing-by-touch.md` (decision 6), issue #703.

## 2026-12-29 — A part sends into an echo and a reverb that it shares

**Decision:** A clip can have `echo` and `space`, 0 to 100, stored by `SET_TRACK_CLIPS` (spec 014, step 6). `playClips` sends each clip into them, live and in the export. A track has one echo for its parts (`PartSends`), made when a clip first needs it, which plays into the track's own effects. Space goes to the reverb that all tracks share, by a fader of its own with the volume, mute and solo of the track. So both sound on after the part, and its neighbours stay as they are.
**Chosen while building, not confirmed by the owner:**

- **The sound of the part itself is not turned down.** What is added is as loud as the wet share of a whole track at the same amount.
- **How often the echo repeats is fixed** (feedback 0.45, as in the prototype), because all parts of a track share it. The amount only says how loud it is. The note length is that of the track's Echo.
- **A slider shows the highest amount in what is selected.** So 0 takes the effect away everywhere in it.
- **Superseded** by "Edit and Effects are two panels" above: **Edit and Effects are one sheet** (`PartBottomSheet`), so what is selected stays from one to the other, and Effects opens on the part in view. The arrows go along the track in both. Another track is a swipe right of the beam.
- **Crush and Tone are off for a part** until step 7 (#703). **Superseded** by the entry above.
- **The project file stays version 4.** An app of a few hours earlier, which knows version 4 but not these fields, calls such a file damaged.
  **What it costs:** measured in headless Chromium with eight tracks playing, as the share of one core that the sound threads take: 3 to 4 % without (one run showed 9 %), about 5 % with an echo on a part each that has sounded, 9 % while all eight sound, 20 % if all eight have Space as well, most of which is the one reverb. Not measured on a phone.
  **Not shown:** the picture does not show effects of parts (spec 014, open question 3), and the agent did not know them until #704.
  **Source:** `specs/014-editing-by-touch.md` (decision 6), issue #702.

## 2026-12-29 — The Effects drawer has the form of Edit

**Partly superseded** by "Plain sliders in Edit and Effects again" above: steps by a tap, and where the note lengths are. The switch and the equal height went with "Edit and Effects are two panels".

**Decision:** Both drawers are a `PartDrawer` with four `DrawerSlider`s and are equally high, with a switch between them (spec 014, decision 5). Undo and Redo are in both.
**Chosen while building, not confirmed by the owner:**

- **A drag that is interrupted is taken back,** as in Edit. It used to be saved, because a Radix slider does not say that it was interrupted.
- **A tap at an end of a slider is a step of 5,** a drag goes by 1.
- **The note lengths of Echo are beside the switch,** where Edit has its actions, and not on the slider. They exist only for a track with a known tempo.
- **The arrows go from track to track,** as long as effects are only of a whole track or the mix. In Edit they move along the track. **Superseded** by the entry above: they go along the track in both (#702).
- **"The whole mix"** is the name in both.
  **Source:** issue #701.

## 2026-12-28 — A held finger and a slider make the same change

**Decision:** Pitch, length, volume and time of a part are changed by holding it in the timeline or by a slider in the drawer Edit (spec 014, step 4). Both go through `usePartChanges`: while one drags, only the picture follows, and letting go is one checked edit.
**Found while building:**

- **A tap on a slider is the step that the buttons had** (a quarter of a doubling, 3 dB), a drag is finer (5 %, 1 dB). **Superseded** on 2026-12-29: a tap brings the thumb there.
- **The slider Time is not stored.** How far a part was moved is known only since the project was opened, found by where the part is, so an undo needs no code of its own.
- **All tracks move by whole beats.** Half a beat would put the rest of the song off the grid.
- **A whole track or the mix goes on playing while it is changed.** Smaller parts are paused and played afterwards. The pitch of a track used to be in Effects, where it could be heard on the way, and that should not be lost.
- **The line worker gets the next change only after its answer,** or a finger that drags eight tracks leaves a queue of lines behind it.
  **Confirmed by the owner:** holding, dragging and pinching, in the prototype. The points above are not.
  **Source:** `specs/014-editing-by-touch.md`, issue #700, PR #711.

## 2026-12-28 — The whole mix has one set of effects, after all tracks

**Decision:** `MixBus` takes in all tracks and the reverb they share, and has the same four effects in the same order as a track. The project keeps them in `mixEffects`, which is absent while all are off, and a project file with them is version 4. `renderMix` builds the same (`addMixEffects`).
**Why its Space is a second reverb:** the shared one plays into the bus. Sending the bus there as well would feed the reverb with itself. It is made when Space on the mix is first used.
**What it costs:** measured in headless Chromium with eight tracks playing and one reverb in use already: the sound threads took 15 to 20 % of a core without effects on the mix, 18 % with Crush, Tone and Echo, 23 % with Space, 26 % with all four. It does not grow with the number of tracks. Not measured on a phone.
**Not affected by them:** the microphone while one monitors it, and the picture, which shows the effects of each track only (spec 014, open question 3).
**Not built:** note lengths for the echo of the mix. It has the fixed delay of 0.25 s. The spec names only `SET_MIX_EFFECT`, and a song has no tempo of its own in the project: the tempo belongs to each track.
**Source:** `specs/014-editing-by-touch.md` (decision 6), issue #701.

## 2026-12-28 — What the picture shows is what is selected

**Decision:** The edit sheet has no buttons for the width of a selection. The zoom chooses it (spec 014, step 3): the part whose length is nearest to what is in view. Below the tracks, the whole mix is one more stop.
**Found while building:**

- **Hits and very long phrases are counted.** A drum loop has no pauses, so the phrases found in it were the whole song. Hits, and phrases longer than a section, are cut into 8 beats on the grid.
- **Swipes come to rest only while it is quiet.** While playing, and with a wheel, nothing snaps: the position is on its way anyway.
- **All of the mix cannot be removed, copied or moved,** only a section of it. All of a track can.
- **A section of the mix is framed in the song strip, but not lit on the ribbons,** because all of them would be.
  **Confirmed by the owner:** the way of selecting, in the prototype. The four points above are not.
  **Source:** `specs/014-editing-by-touch.md`, issue #699.

## 2026-12-28 — Features depend on each other in one direction, and lint checks it

**Decision:** Features are sorted into layers (`FEATURE_LAYERS` in `eslint.config.js`). Each may use its own layer and those below. What stood in the way was moved, not rewritten. New are `storage/`, `selection/` and `timeline/`, and `ProjectPage` is in `workstation/`, because it puts everything together.
**Why:** all 17 features depended on each other in one large circle, though no two files did. So nothing could be understood, tested or moved to a server alone, and nobody noticed when a new dependency closed the circle further.
**Within the lowest layer the circle stays:** `AudioService` creates the services, and they read it through `useAudioService`. Taking it apart would cost more than it gives today.
**Bundle limit 24 KB instead of 22:** the code that finds notes no longer pulls code of the picture into the first chunk. The first chunk is about 6 KB smaller (minified) and the timeline's as much larger.
**Source:** owner's go-ahead, 2026-12-28; the codebase assessment of the same day.

## 2026-12-28 — What is saved or undone is in the project, what is live is in a signal

**Decision** (owner): both kinds of state stay, and this rule says which to use. The wording is in CLAUDE.md, "Design Principles".
**Why:** they do different jobs. An immutable project with checked steps gives undo, saving and the agent's edits. Signals re-render only what reads them, which matters for state that changes while one listens or drags.
**What it costs:** volume, mute, solo and effects are in both places and have to be kept in step, and the React Compiler cannot be used (2026-02-22).
**Source:** owner in the project chat, 2026-12-28.

## 2026-12-28 — After an effect is committed, the screen comes first

**Decision:** The preview of a slider drag (`usePreviewOverlay`) now also covers the time between a commit, undo or an edit by the agent and the end of the new analysis. The few seconds on the screen are rendered and analysed first, then the whole track replaces them.
**Why:** measured on a desktop with a track of four minutes and Space: the screen is right after 0.16 s, the whole track after 22 s. Until now the old picture came back for those 22 s. While the worker still looks for beats, right after a track is loaded, the screen also waits for that (8 s).
**Outdated work stops.** An `AbortSignal` goes to the render and to the worker. A render cannot be stopped, and one that is left suspended keeps its memory, so its nodes are removed and the rest runs through empty: 0.1 s instead of 7. Percepts take a break every 5 s of sound, in which a cancellation arrives or a preview goes ahead.
**Not for a change of pitch:** the notes in the picture move only with the analysis of the whole track.
**Source:** `usePreviewOverlay.test.ts`; "Performance lessons from established DAWs", 2026-12-28.

## 2026-12-28 — Analysis makes way for a recording, and gives its memory back

**Decision:** From count-in to stop, `AudioService` holds the queues of the analysis worker and of the instrument recognition. What runs already goes on, and so do percepts, because a track without them has no picture.
**Why:** a sound that drops out of a take is lost. An analysis can come later.
**A worker that has had nothing to do for 30 s is closed** (`IdleTimer`: analysis, instruments, lyrics). WebAssembly never gives back memory by itself. Measured with a track of 3 s, without the instrument models: the page fell from 219 to 130 MB. The next request starts the worker again, and models come from the browser's cache.
**Dropouts are only counted by Chromium** (`playbackStats`), also in the log overlay. The clock of the audio context is no replacement: it caught up after half a second of dropouts, so they could not be seen in it.
**Source:** "Performance lessons from established DAWs", 2026-12-28; `scripts/measure-memory.mjs --settle 45`.

## 2026-12-28 — A track that nobody hears stops after a second

**Decision:** When mute, solo or an audition of another track leaves nothing to hear of a track, `AudioChannel.rest` stops its sources and disposes of its effects a second later. `wake` builds the effects again and joins in where the transport is.
**Why:** in headless Chromium, eight muted tracks with all effects took 21 % of a processor core, against 30 % when heard. At rest they take 3 %, the same as without effects. Stopping only the sources still left 17 %, because Crush and the feedback of Echo go on without input.
**A second later, not at once,** so that trying a solo does not take everything apart, and changes of volume can finish.
**The effects are disposed of, not disconnected:** an echo that is only disconnected keeps old sound and would play it on return.
**Source:** `e2e/unheard-tracks.spec.ts`; "Performance lessons from established DAWs", 2026-12-28.

## 2026-12-28 — All tracks share one reverb

**Decision:** Space is no longer in `EffectsChain`. `SpaceSend` splits what comes out of a track's channel into its own sound and its share of the one reverb in `SharedSpace`, live and in the export.
**Why:** measured in headless Chromium with eight stereo tracks and a reverb of 4 s: 55 % of a processor core with a reverb each, 9 % with one, 3 % with none. The reverb costs over four times as much as Crush, Tone and Echo together.
**It sounds the same,** because Space is the last effect and volume, mute and solo come before the split. With the same impulse response, both ways differ by -140 dB.
**One difference:** what is muted or turned down no longer cuts off reverb that already sounds. It fades out, as in other DAWs.
**`renderTrackOffline` keeps a reverb of its own:** it renders one track for the picture.
**Source:** "Performance lessons from established DAWs", 2026-12-28; owner's go-ahead the same day.

## 2026-12-28 — The React Compiler stays off, although it would work with signals

**Decision:** The compiler is not turned on. Look again if sheets or zooming feel slow on a phone.
**What works:** hooks that return plain values, read with `useSyncExternalStore` as `usePlaybackPosition` does. With these in the workstation, toolbar and mixer, and the compiler on for them, all unit tests and 126 e2e tests passed.
**What it gains there:** measured in headless Chromium, eight tracks, CPU slowed four times, script time (medians of three): opening and closing the mixer 205 to 166 ms, a zoom step 16 to 9 ms, a step of a fader drag 15 to 13 ms. Playing makes no React commits either way. The main file grows by 4.5 KB compressed. The new hooks alone gain nothing.
**Why it cannot simply be turned on:** with the hooks as they are, two things broke. `useKeptSelection` kept its first value for good. And the compiler moved the read of `playback.transportTime` from an effect in `useTimelineScroll` into rendering, so the timeline rendered about 60 times a second while playing. One of 2,047 unit tests noticed the first, none the second.
**Cost of going on:** the compiler skips every function with an `eslint-disable` for the rules of React hooks, or one that reads a ref while rendering. `StringTimeline` is among them.
**Source:** trial of 2026-12-28 (code in commit 0c15d6d, reverted); owner's decision the same day. Follows the entry of 2026-02-22.

## 2026-12-27 — An arrangement is a list of stretches, and each track is cut at its own notes

**Decision:** Every edit of the whole song (`arrangeSong.ts`) says which stretches of the song follow each other. `arrangeParts` lays each track out by them. Repeat, move, copy and remove are then the same thing, and stretches that follow each other as before are joined, so what is not cut stays as recorded.
**A track is cut at its own note nearest to the beat,** if one is within a quarter of a beat, otherwise 10 ms ahead of the beat. Copies are placed by the beat, not by the cut, so players stay as far apart as they were. If a note would then begin before the song does, all tracks begin that much later.
**Where time is taken out, a held note rings on for at most a beat; after a part that is repeated, copied or moved, for up to four beats. What is left of a note whose beginning was taken out goes too.** Except when it lasts more than four beats longer: a pad is no note that ends, and it would leave a hole. The number is a choice, not measured by ear.
**Two lists of beats.** The picture lights up only on beats that are heard. Edits and the count-in use a grid that goes on through silence. The grid leaves out a beat when the song ends within 30 ms after the last, because beats are found about 13 ms early and a loop would otherwise get one beat too many.
**A fade over several clips goes in steps of volume,** because a clip can only fade to silence. The last eighth is one piece that fades by itself. (Superseded: see 2026-12-30.)
**Drums are counted in beats in a section,** not in phrases: a loop is one long phrase.
**Removed notes are found from their neighbours** (`findGaps.ts`), because a clip that is gone does not say where it was. Where time was taken out, or a copy took the place of a note, nothing is missing.
**Source:** `specs/013-clips-and-arranging.md`, milestone 7; issue #672.

## 2026-12-27 — A changed note is rendered for itself, and keeps its attack

**Decision:** A clip can have `semitones` and `stretch`. `TrackPieces` renders each such clip alone, from the original recording, and `playClips` plays the result in its place, live and in the export.
**The first 60 ms are never stretched.** Measured with signalsmith-stretch 1.3.2 in headless Chromium: held twice as long, a note that began within 2 ms took 60 ms to reach its level. With its attack at its own speed it begins as recorded, and the rest is slowed a little more.
**Therefore changed clips are never joined,** also where the recording runs on: each note of a phrase keeps its own attack, and one more edit renders only one note again.
**`length` stays that of the recording,** and the clip lasts `length * stretch`. Cutting a clip then needs no special case, and checking it against the recording neither.
**A held note sounds over the next one,** as a moved one does (spec 013, decision 1). Several notes are stretched together from the first one on, so that they keep their rhythm. The rest of the track stays where it is.
**Four taps double or halve a note.** A step is a factor of 2^(1/4), so the same number of taps leads back exactly.
**For the whole track, pitch is the setting of the effects sheet,** not that of every clip: one render instead of hundreds. Both add up, and each is rendered from the original only once.
**After loading, a changed note is silent until it is rendered,** as a shifted track is (spec 011, decision 3). After an edit, the sound from before plays on.
**Rendered in a worker, not in an offline audio context.** As a worklet, the library was stuck after about 125 renders, because Chromium keeps the WebAssembly memory of every context (`CLAUDE.md`). In the worker, one instance renders everything, in 26 instead of 41 ms.
**Cost:** 26 ms for 0.4 s of stereo that comes out twice as long, on a desktop. Not measured on phones.
**Source:** `specs/013-clips-and-arranging.md`, milestone 6; issue #671.

## 2026-12-27 — The selected note is where the beam is, and one track is in focus

**Partly superseded** by "What the picture shows is what is selected" above: the beam still says which note, but the zoom says how much around it, and swiping between tracks needs an open drawer.

**Decision:** The edit sheet (`EditBottomSheet`, `useNoteEditing`) has no selection of its own: it is the last note that began at the position of the transport. Edit mode is gone. In its place, one track is in focus as long as a project is open (`trackInFocus.ts`), for the effects and the edit sheet alike, and a swipe right of the beam or the arrows there change it at any time.
**Pausing now goes back to what was heard.** The transport runs ahead of the speaker, and more so with wireless headphones. Without this, a pause selected a note that nobody had heard yet, and went on after it.
**Focus is silent.** Bypassing mute and solo and making the others 12 dB softer is gone (`setEditFocus`). `TrackService.setAlone` plays one track alone while an edit is heard, if asked for. The effects sheet still dims the other tracks in the picture, but a muted one now stays hidden beside it, because it is silent.
**A removed note goes back to where it was recorded,** also if it had been moved. Its clip is gone, and with it where it was. Undo knows.
**A half step of the beat per tap** for earlier and later: the rhythm stays, and two taps make a beat.
**Whole selections are cut at every note,** and joined again where nothing differs, so that a phrase moved there and back leaves no trace.
**Left for #672 (built there, see above):** a note held over from before a cut that rings on (spec 013, decision 0). In one recording it cannot ring on under a note that is removed, only across time that is taken out.
**Source:** `specs/013-clips-and-arranging.md`, milestone 5; issue #670.

## 2026-12-27 — The picture is made from arranged percepts, not from arranged lines

**Decision:** The line worker lays out the percepts of a recording by the clips and builds the lines from the result (`trackLines.ts`). An edit sends it only the clips.
**Why not cut the finished lines,** which would be less work: a line leans towards the next note, settles in a pause and leaves echoes of past pitches. Cut afterwards, it would lean towards notes that are gone.
**What does not follow the edit:** whether a track is drawn as chords, as percussion or as one line, its lane, and the loudest moment that all tracks are drawn against. They come from the whole recording. Otherwise the rest of a track, or all the others, would change their look when a note is removed.
**Where two pieces sound together, the louder one is drawn.** Their notes are all there.
**A word is shown where its middle is heard,** so a cut through it neither doubles nor loses it.
**Cost:** for ten minutes in 2,000 pieces with 2,000 notes, about 80 ms more per edit in the worker (Node, on a busy machine), on top of about 250 ms for the lines themselves.
**Left for #672 (built there, see above):** beats that go on where their track is cut out. Until then there is no beat in such a gap, and a count-in there counts at the distance of the beats around it.
**Source:** `specs/013-clips-and-arranging.md`, decision 5; issue #669.

## 2026-12-27 — Clips are scheduled a few seconds ahead, by the same code live and in the export

**Decision:** `playClips` takes over from `Tone.Player` in `TrackPlayer` and `renderMix`. It starts clips from the one recording in memory, 4 seconds ahead, and is called again once a second. An edit compares the old and the new pieces and crossfades only what differs.
**Why not all at once,** as the spec had planned: 500 pieces were fine, but with 2,000 the sound ran at 0.44 of its speed in desktop Chromium. Offline, 60 s with 1,000 pieces took 7.3 s, and 0.4 s when scheduled little by little.
**Why fades are linear:** where a cut runs on in the same sound, only another level or a trimmed edge apart, both halves add up to exactly the sound. The price is a dip of up to 3 dB for 10 ms between two different sounds.
**Where a recording itself begins or ends, there is no fade,** so that a repeated loop keeps its first attack.
**Fields that a later version adds to a clip** (pitch and length of a note, #671) need version 3 of the project file, because version 2 would play them wrongly.
**Source:** `specs/013-clips-and-arranging.md`, decisions 1, 2 and 8; issue #668.

## 2026-12-27 — The agent names notes, beats and seconds, and the app finds the cut

**Decision:** The agent's tool has edits such as remove, repeat and move, with _what_ given as note numbers, a phrase, beats, seconds or the selection. `arrangingEdits.ts` turns them into clips with the functions of the edit sheet. The agent never writes a list of clips.
**Why:** models are bad at adding up long lists of times. All 65 test requests passed three times with the first instructions, held-out ones included, so the variant with clips was not tried.
**What it costs:** 0.9 cents a request on average, instead of 0.4 (2026-12-27, Opus 5.6 medium). Most of it is the project text with the notes of the track in focus, which is new with every request and so never cached. Notes as lines of text and one shared definition of _what_ in the tool (`$defs`) cut the first draft's input by more than a third.
**The selection outlives its sheet:** `selectedNotes` is what the picture lights up, and ends with the sheet. `keptSelection` stays for the agent, by where the notes are in the recording, so it follows later edits.
**Source:** `specs/013-clips-and-arranging.md`, decision 7; issue #673.

## 2026-12-27 — Work on recordings waits its turn outside the worker

**Decision:** The analysis and the recognition of instruments send one recording at a time to their worker (`JobQueue`). Looking for notes has a queue of its own.
**Why:** every request copied its recording at the moment of asking. Measured with `scripts/measure-memory.mjs` in headless Chromium, eight stereo tracks of four minutes, opened for the first time: 5,247 MB at the highest before, 2,055 MB after, and no slower. Opening the project again is unchanged (about 1,070 MB while loading, 780 MB after), of which 646 MB is sound.
**What it repaired besides:** with several new tracks at once, no instrument was recognised (0 of 8, now 8 of 8), because the ONNX sessions were asked while they were busy.
**Why two queues for the analysis:** notes take longest, and the worker answers other requests while it looks for them. In one queue, the picture of a new track would wait for the notes of all tracks before it. The price is a second copy.
**Not measured:** phones (#647), and the notes of the long tracks, which take too long without a graphics card.
**Source:** issue #180.

## 2026-12-27 — The agent's sign-in speaks to Netlify Identity directly, and fails closed

**Decision:** `signIn.ts` (browser) and `server/identity.ts` (function) call Identity's own addresses. The function asks Identity about the token and about its settings with every request, and lets nobody in while registration is open.
**Why not `@netlify/identity` 2.0.1** (its source, read 2026-12-27): it signs out when the session cookie `nf_jwt` is gone, so once per browser session, and when a refresh fails for lack of a connection. It also cannot accept an invitation with Google. `gotrue-js` can, but signs out without a connection too.
**Why ask for the settings each time:** Identity is open to everybody by default, and nothing would show that. A wrong setting now stops the agent, which someone notices.
**Why a header and not a cookie:** other sites cannot make a browser send it.
**Source:** `specs/012-mix-agent.md`, decision 1; issue #654.

## 2026-12-26 — Export renders the project again through the parts that playback uses

**Decision:** `renderMix` builds all audible tracks in one offline context, with the effect builder and volume calculation of playback, and `encodeWav` makes a 16-bit stereo WAV of it. What is audible comes from the project, not from the live channels, because the open effects drawer changes those.
**Why not record the output:** it would take as long as the song plays.
**Why WAV:** it opens everywhere. MP3 needs an encoder and waits until someone asks (#646).
**A mix over full scale is turned down as a whole,** and the message says by how much. Playback clips there, so the file is then quieter than what plays, by the same amount everywhere.
**The tail ends 60 dB below the loudest sound of the mix,** not below full scale, so that a quiet mix keeps its echo.
**Source:** `specs/011-editing-foundation.md`, decision 6; issue #635.

## 2026-12-26 — Pitch shift renders the original again and exchanges the player only

**Decision:** The project stores `pitchSemitones`. `TrackPitch` renders the original offline and holds one shifted version at most; `TrackPlayer` exchanges the player behind a fixed node with a 20 ms crossfade, so channel, volume and effects are not touched. Renders run one at a time over all tracks.
**Why one after the other:** memory. Three minutes of stereo take about 70 MB, and a project can open with many shifted tracks. The price is that a newer value waits for a render that is already going on, because an offline render cannot be stopped.
**Why the analysis carries its own pitch:** the notes are shifted by what the percepts were made from, not by what the user asked for. Between a tap and the new analysis the two differ, and the ribbon would mix both.
**Each tap is an undo step,** although quick taps are rendered once.
**Source:** `specs/011-editing-foundation.md`, decisions 3 to 5; issue #634.

## 2026-12-26 — Edits are the reducer's own actions, checked, in a store outside React

**Decision:** `ProjectHistory` replaces `useUndoReducer`. `edit(commands)` refuses a command with a reason (`checkEdit.ts`), applies all commands or none, and makes them one undo step. No second vocabulary for the agent of roadmap phase 2: the reducer's tuples are the commands.
**Why a store:** `edit` has to answer at once, and two edits in a row must see each other. React reducer state is only visible after the next render.
**Why the way back is computed when a step is undone:** redo used to replay the original action. For an upload that made a new track, with another colour and no instrument.
**Why not snapshots:** undo would also throw away an instrument or tempo found in the meantime.
**A new track's record is complete** (volume, mute, solo, effects). Undo of the first volume change used to fall back to 100, which made a quiet file 14 times louder than before.
**Source:** `specs/011-editing-foundation.md`, decisions 1 and 2; issue #631.

## 2026-12-26 — The beat comes back as light at the beam, not as a grid

**Decision:** `rhythm/findBeats.ts` turns ticks and onsets into beats, `selectBeatTrack.ts` picks the one track that carries them, and the beam brightens on each beat. The picture stays a pure function of features, time and parameters.
**Why not rungs:** String mode shows 0.75 s, about one and a half beats, and marks that slide left together read as scrolling (spec 010, perceptual basis 12).
**Why drums come first:** see `kb/domain.md`; confidence alone can choose the off-beat.
**Why a pause ends a run of beats:** smoothing across it moved the beats on both sides (#590, closed with the runway, whose code had that flaw). Ticks without an attack in the last four beats are left out, so the tracker's guesses in silence never show.
**Why not along the ribbons too:** built and tried as `beatWave`, then removed. The ribbons already carry the note onsets to the left as light, and a second travelling light could not be read next to them.
**Source:** owner request, 2026-12-26.

## 2026-12-26 — The runway and the tuning panel are removed; String mode is the only view, its look a config file

**Decision:** Owner: "Remove the old runway entirely. Also remove the configuration panel. String mode parameters stay in config files." `?runway`, `?tune` and everything only they needed are gone, and `features/spectrogram/` became `features/analysis/`, which measures and draws nothing. This settles #619 and replaces the fallback in the entry below.
**Without WebGL2** the project page shows a notice where the picture would be. Playback, mixing, effects, recording and analysis work, because `StringTrack` hosts the analysis and draws nothing.
**Projects of earlier versions are not supported** (owner, same day: "Remove support for old projects"). There are no recordings to keep, so nothing is converted. The app keeps its projects in a new database, `mawimbi`, version 1, and ignores `mawimbi-db`. With it went the chain of schema upgrades, the retired `spectrograms` store, the filling in of effects that an old project lacks, and the migration of old effects hashes (`HASH_FORMATS`).
**From here on, a change of the stored format needs a decision:** raise the version and upgrade, or drop support again. A raised version waits for ever while another tab holds the old one, so handle `blocked` then (#593).
**Percepts are analysed again by effect cleanup, not by a scheduler:** the next commit cancels the running one, so an old result cannot land after a newer one.
**Bundle limit 22 KB instead of 20:** the timeline's chunk now holds the code it used to share with the runway. Everything the timeline loads went from 24.6 to 20.7 KB (gzip).
**What went with the runway:** the spectrogram picture, the piano roll, beat rungs, onset ticks, the arrival pulse, sparkles and the loudness meter at the playhead. Melody and rhythm are still computed and stored, for tempo, Echo and the ribbons. Entries below about these parts are history.
**Source:** two owner requests, 2026-12-26; `specs/010-string-mode-flowing-present.md`, decisions 12 and 13.

## 2026-12-26 — String mode replaces the runway, on a WebGL2 renderer, with the analysis kept outside the view

**Partly superseded** by the entry above: there is no runway to fall back on or to compare with.

**Decision:** The timeline draws `features/stringmode/` in one instanced WebGL2 call per frame (spec 010, #614). Without WebGL2 the runway stands in; there is no second renderer for String mode. Each view is its own lazy chunk, and only one is mounted.
**Why WebGL2:** the picture needs a profile across a bending ribbon, which a Canvas 2D gradient cannot give, and Canvas 2D took 2 to 5 ms of script per frame for 8 tracks. Cost does not depend on the song's length, because features reach the GPU in 25.6 s pages.
**Why the lines have their own small worker:** building them takes about 70 ms per ribbon for a ten-minute song, too long for the main thread, and the analysis worker can be busy with Basic Pitch for ten seconds.
**Why perceptual features are persisted (`percepts` store):** the CQT's frames are released after the tiles are made (#540). Listening in on the first pass costs 4 % more; running it again would double it.
**Why the live ribbon has its own microphone tap:** the shared worklet analyser never starts (#621), and repairing it would have changed the runway's meter, which had to stay as it was.
**Clock:** the picture shows the time being _heard_: transport position minus look-ahead and output latency. `transport.seconds` alone is 50 ms early in this app.
**Source:** `specs/010-string-mode-flowing-present.md`, PR #614.

## 2026-07-26 — The pulse is continued past the last _tracked beat_, not past the last onset; gaps are not filled, because neither essentia nor the grid produces one

**Decision:** spec 008 milestone 6 (#572) ships only the tail half of Goal 5. `extrapolateTicks` continues the induced grid past its final point at the median of its last `LOCAL_INTERVAL_WINDOW_BEATS` intervals — the same span `induceBeatGrid` smooths over, so the ghost continues at the tempo the last drawn rungs already show — bounded twice: by `PHANTOM_HORIZON_BEATS` (4) and by the number of intervals actually observed. The "or across a detected gap" clause of the issue is **not built**.
**Why the gap case has no subject:** essentia's `RhythmExtractor2013` does not stop tracking when the beats stop (see `kb/domain.md`), so no fixture in this repo produces a gap in the ticks at all. And a gap injected synthetically does not survive `induceBeatGrid`: its median-then-mean smoothing rejects the long interval as an outlier, then the phase pass absorbs the discrepancy across the window, so a 4 s hole in a 0.5 s pulse comes back as **nine grid points spaced 0.889 s apart, none of them on a played beat** — a locally wrong grid rather than a hole for a second pass to detect. That is a real (if currently unreachable) flaw in M3's regularization, and fixing it means extrapolating from the raw ticks instead — a different change with its own evidence, not a clause of a cuttable stretch milestone.
**Why the horizon is bounded twice:** the beat bound alone is absolute, so the shortest grid that exists at all (three ticks, `MIN_TICKS_FOR_GRID`) rendered four guesses against three tracked beats — mostly ghost, the opposite of what a bounded horizon is for. The second bound is "never continue further than the evidence being continued" and binds only on grids of five points or fewer (`/code-review` on PR #589). Note the first bound is a count of _beats_, not seconds: at `RhythmAnalyser`'s 40 BPM floor it reaches 6 s.
**Also settled — the arrival pulse deliberately does _not_ continue.** `anchorBeatTimes` excludes the phantom times, so the meter's flare stops at the last tracked beat while ghosted rungs keep going past it. The asymmetry is the point: a faint rung can say "I'd expect one here" — `PHANTOM_RUNG_OPACITY` (0.1, against the rungs' 0.32) is that sentence — but the flare is an _arrival_, binary and full-strength, with no vocabulary for a guess, so firing it on an extrapolation would claim a beat landed when nothing was detected. Both `/code-review` passes raised it as worth stating rather than leaving implicit; if QA wants continuity there it needs its own faint envelope.
**Source:** Issue #572, PR #589 and its two `/code-review` passes; `specs/008-rhythm-visualization-runway.md` Decision 5.

## 2026-07-26 — The two rhythm layers thin differently: rungs drop, ticks fade — and onset ticks share the track's melody canvas rather than getting one of their own

**Decision:** spec 008's level-of-detail rule splits by layer (milestone 4, #570). Beat rungs thin by _stride_ (`visibleRungStride`, every 2nd or 4th below a spacing floor); onset ticks are never dropped, and crowding is answered by _alpha_ instead (`onsetTickOpacity`, fading toward a floor below `MIN_TICK_SPACING_PX`). This is what spec Decision 2's dissent already prescribed ("drop to every 2nd/4th rung … fade ticks below a threshold"); the reason it holds is that the two layers make different claims. A halved grid is still a truthful reading of the same pulse — tapping half-time is a legitimate percept — while a dropped tick asserts that an event the analysis found did not happen, which is the one thing the nuance layer exists not to do.
**Why it is not optional:** a dense track runs ~5–15 onsets per second (Decision 1), which at `MIN_PIXELS_PER_SECOND` (50) puts 2.5 px marks 3–10 px apart — both rails paint as one solid bar and the tick-vs-rung offset the layer exists to show becomes unreadable. The zoom range reaches this, it is not hypothetical. Raised by `/code-review` on PR #587, which correctly separated "rejecting a stride is right" from "leaving nothing in its place is a gap".
**Density is measured from the visible marks, not a median over the take:** `canvasHeight / ticks.length` after windowing, which is O(1) and needs no sort — legibility is decided by what is crowded _on screen_, and the alternative would put a per-frame sort of every onset in the take on the one loop mawimbi#541 exists to keep allocation-free (the `BeatGrid.medianInterval` lesson from `/code-review` on PR #585, applied without needing the memo it required).
**Also settled — onset ticks draw into the melody piano roll's canvas, not a third one.** Both are annotations of the same track, so both must inherit the `.timeline__track` ancestor's focus/edit/mute `opacity` identically; sharing gives them one clear, one dirty check and one full-window surface per track instead of two. That inheritance _is_ the mechanism — there is no dimming code in the rhythm layer at all — and it is why the rungs, which are stream-level, correctly stay on their own project-level canvas (spec Decision 2).
**Source:** Issue #570, PR #587 and its two `/code-review` passes; `specs/008-rhythm-visualization-runway.md` Decision 2.

## 2026-07-25 — The effects chain is `crush → tone → echo → space`, and the params hash carries the chain itself so a reorder invalidates only the renders it changes

> **Partly superseded** (2026-12-26): the effects-hash migration is removed. The chain order, the hash field order, the chain field and `CRUSH_MAX_WET` stand.

**Decision:** `EFFECT_ORDER` becomes `['crush', 'tone', 'echo', 'space']` — the conventional pedalboard/mixing order (distortion, then tone shaping, then the time-based pair with reverb last), so the lowpass tames the harmonics Crush adds _before_ Echo and Space repeat them instead of filtering an already-reverberant signal. Crush stays first, so spec 007 Decision 5's "distortion before space" still holds; only Tone's position changed. The drawer's slider order follows automatically — `EffectsBottomSheet` renders straight off the constant, and a chain the UI lists in a different order than it applies would be its own bug.
**Why the hash needed a new field:** `hashEffectAmounts` answers "do these persisted tiles still describe what this track sounds like?", and chain order is part of the answer — a filter into a reverb is not a reverb into a filter. Amounts alone can't express it: a track with `space: 30, tone: 30` hashes identically before and after the swap while sounding different, so its spectrogram would read as current forever. The hash now leads with a bracketed chain field — that track's is `[tone>space]:0:30:0:30:0.250` — built from `EFFECT_ORDER`, so any future reorder invalidates the affected renders with no migration code at all.
**Why only the _active_ effects are listed:** amount 0 disconnects the node entirely (bypass, not `wet: 0`, spec 004 Decision 3), so a dry or single-effect render is bit-identical whatever the order around it is (hence `[tone>space]`, not `[tone>echo>space]`, for the example above — its echo is at 0). Listing bypassed effects would have marked _every_ track in _every_ existing project stale — and the overwhelming majority of tracks are dry — re-rendering and re-analysing them for a change none of them can hear, which is exactly the mass re-analysis `normalizeEffectsHash` exists to prevent. Listing only the active ones makes the invalidation precisely as wide as the audible change: two-or-more-effect tracks re-render, everything else keeps its tiles.
**The amount fields keep their own layout (`HASH_FIELD_ORDER`), which a reorder does not move.** Emitting them in `EFFECT_ORDER` would have made a reorder permute the amount layout as well, invalidating every _single_-effect render too — the precision the chain field buys, given away one line later. Amount layout is append-only and chain order is free to move; the two changing for different reasons is the point.
**Migration:** `LEGACY_EFFECT_ORDERS` became `HASH_FORMATS` (`{layout, hasDelay, hasChain}`), which now lists **the current format as well as the legacy ones** — a current hash migrates to itself. That is the load-bearing part: an early return on "it has a chain field, so it must be current" reads as an optimization and is a trap, because it makes every hash _this_ build writes unmigratable, so the next widening (#561's transform params) would find them all unrecognized and re-analyse every track in every project — the same mass re-analysis this function exists to prevent, one level up from the delay-field version of it. The lookup keys on (chain field?, delay field?, amount count). A pre-chain-field hash migrates to a chain field built from **its own** order, not the current one — the amounts move to today's layout, but the chain a render passed through doesn't change retroactively — and the pre-reorder macros-plus-delay format carries its _stored_ delay across rather than recomputing the unsynced default, so a synced echo's render isn't marked stale for nothing.
**Source:** this session and its two `/code-review` passes (the early-return trap was a review finding, caught before merge); supersedes the chain-order half of the 2026-07-25 Crush entry below.

## 2026-07-25 — The track record owns a track's instrument; the classification service is a session cache hydrated from it, and classification only ever fills an empty field

**Decision:** `resolveInstrument(track, classification)` (`features/classification/resolveInstrument.ts`) is the one rule for "what instrument is this track" — `track.instrument` first, the service result only as the live channel for an upload that has no persisted label yet. `InstrumentClassificationService.hydrate(trackId, label)` seeds a `done` entry from the persisted label, called from `useRestoreAudio` _before_ `restoreTrack`, and `useClassificationSync` dispatches `SET_INSTRUMENT` only for a track that has no instrument at all. Classification still gets no IndexedDB store of its own: the label on the track record _is_ its persisted form, same as `Track.tempo` for the rhythm scalars (2026-07-25 entry below).
**Why:** the service cache is in-memory only while `restoreTrack` fires the same `onTrackCreated` hook `createTrack` does (CLAUDE.md), so every reload re-derived a label the project already stored — and the re-derived value then outranked the user's own. Concretely: a manual correction from the Channel dropdown was invisible in-session whenever any classification existed (including the `unknown` a sub-2.1s clip produces without ever reaching inference) and was overwritten in persisted state on the next load. The precedence flip is what makes the dropdown mean anything; hydration is what stops the re-run that overwrote it.
**Why it reached the lyrics feature too:** `LyricsBottomSheet` filtered vocal tracks on live service state alone — the only consumer that didn't fall back to the track record — so a restored vocal track read as "No vocal tracks detected" until re-classification finished, and permanently if it failed. A hosted-model outage is a documented live risk (`kb/product.md`), and the transcription it hid was already sitting in IndexedDB. Feature-level state that gates access to _other_ persisted data must be derived from persisted state, not from a session cache.
**Also settled — only `done` outranks the persisted label.** `hydrate` skips a completed classification and replaces anything else. The cache is a session-long singleton that nothing clears in production (`reset()`/`removeClassification()` have no non-test callers), so guarding on "an entry exists" would strand a track whose first attempt failed — and re-entering the project would re-run the whole model download for a label already on the record.
**Source:** PR #584 and its `/code-review`.

## 2026-07-25 — The induced beat grid smooths twice, with clipped windows; both "better" edge strategies were implemented and measured worse

> **Superseded** by 2026-12-26 "The beat comes back as light" (`findBeats.ts`, `selectBeatTrack.ts`).

**Decision:** `induceBeatGrid` (spec 008 M3, #569) runs the _same_ estimator over two series — the inter-beat intervals, integrated into a locally-isochronous model, and the residual of the played ticks against that model, which re-anchors the phase locally. The estimator is a windowed **median then mean**, both over a window clipped at the series' ends (`GRID_SMOOTHING_HALF_WINDOW = 4`).
**Why two passes:** the median rejects a mis-tracked beat, but neighbouring medians over ±30 ms of jitter still differ by several milliseconds — and a grid interval is a local interval _plus the change in phase across it_, so both series' position-to-position noise lands directly in the rendered spacing. One pass measured a 33 ms spread across a fixture that is exactly 500 ms throughout; two passes bring it to 7.5 ms (max deviation 4.5 ms, ~1 px at the default zoom).
**Why clipped windows, despite the known bias:** clipping reports the tempo ~2 beats late at the ends, measured at 20 ms on the accelerando fixture (100→140 BPM). Both alternatives were built and measured, and both trade that bounded, decaying bias for unbounded noise amplification exactly where there is least data. A symmetric window that shrinks toward the ends is unbiased but collapses to one sample at the very ends, letting the first and last beats' jitter through untouched (24 ms swing on the ±30 ms case). Extrapolating the interior trend outward is unbiased on a genuine ramp but reads noise as trend on a steady pulse, inventing a 523→510 ms accelerando that isn't there. Odd (antisymmetric) reflection fails the same way, since a reflected sample is `2 × endpoint − …` and so amplifies the endpoint's own jitter.
**Consequence for tests:** the accelerando local-interval tolerance is 25 ms, not tighter, and that number is the documented edge bias rather than slack.
**Source:** `features/rhythm/induceBeatGrid.ts`, #569.

## 2026-07-25 — The rhythm anchor is chosen for determinism, not for whichever track's data happens to be ready

**Decision:** `selectRhythmAnchor` (spec 008 Decision 3, #569) ranks audible tracks by `Track.tempo.confidence` alone. Ties break toward the front of the track list, and a track that clears the threshold stays the anchor even while its beat ticks are still loading or re-extracting.
**Why list order rather than the "earliest-created" the issue specified:** track records carry no creation timestamp — `trackId` is a v4 UUID and `index` is renumbered on every reorder and delete — so creation order isn't recoverable from state. What the tie-break is actually for is that identical inputs always pick the same anchor, which list order delivers.
**Why not fall through to a lesser track whose grid is ready** (raised and declined in `/code-review`): confidence lives on the track record (project JSON) while ticks live in the `rhythms` store, and the two restore independently — so falling through would make the anchor depend on IndexedDB load order, rendering one track's pulse and then snapping to another's purely on timing. The gap is transient by construction: a missing `rhythms` row is what `restoreOrExtractRhythm` re-extracts, and until it lands, "no rungs" is the honest degradation Goal 2 asks for.
**Also settled — audibility is not `!track.mute`.** It mirrors `TrackService`'s own rule (`!mute && (!hasSolo || solo)`) against the project record, so soloing a sibling correctly removes an otherwise-confident track. The reducer writes `mute`/`solo` from the same handler that writes the signals, so the two can't drift.
**Source:** `features/rhythm/selectRhythmAnchor.ts`, #569.

## 2026-07-25 — Tempo-synced Echo stores the _subdivision_ and derives the delay from the current estimate; the control shares the Echo row because the drawer has no room for another

**Decision:** a track persists `echoSync?: EchoSubdivision` (spec 007 M4, #560) — never a delay time. `selectEchoDelaySeconds` (`features/tracks/echoSync.ts`) resolves `subdivision × 60/BPM` wherever the echo is played or rendered: live chain, `renderTrackOffline`, the preview window, and the params hash, which carries the _resolved seconds_ rather than the subdivision name. This settles spec open question 3 against the issue's stated v1 ("computed at commit time from the then-current estimate").
**Why:** `useTempoSync` re-dispatches whenever a re-analysis changes the scalars, so a frozen commit-time delay would leave the echo disagreeing with the BPM badge directly above it — silently, and only for tracks that were re-analysed. Deriving instead makes the badge and the echo two readings of one number: a re-estimate moves both, and an estimate that _loses_ confidence drops the sync back to the fixed 0.25 s in the same render that hides the badge. The hash carrying the resolved seconds is what makes the tiles follow (a re-estimate reads as stale); the hash ignores the delay entirely while Echo is bypassed, since the node isn't in the chain then and re-analysing every track the moment its estimate lands would buy nothing.
**Also settled — no implicit default subdivision.** Each button commits its own subdivision and tapping the pressed one turns sync off, so the ¼-vs-dotted-⅛ default the issue asked us to assume has no moment at which to apply. Enabling _is_ choosing.
**Also settled — placement.** The subdivision control shares the Echo row instead of taking a row of its own: at `BottomSheet.tsx`'s 160px small snap, four macro rows plus the header already fill the sheet, which clips rather than scrolls (`kb/verification.md`, 2026-07-25). The measured cost is that a synced track's Echo fader is 170px against its neighbours' 292px at a 360px content width — ~40% less drag travel on one macro, flagged for the spec's human-QA pass. The alternative placement (beside the BPM badge in the header) was rejected on measurement too: it squeezes the filename to ~34px on a 360px viewport.
**Source:** Issue #560, PR #582 and its `/code-review`; `specs/007-musical-effects.md` Decision 5 and open question 3.

## 2026-07-25 — "Confident tempo" is one product-wide constant at 1.1, and the tempo estimate is consumed from the rhythm pass, not re-derived

**Decision:** `MIN_TEMPO_CONFIDENCE = 1.1` (`src/features/rhythm/tempo.ts`) is the single threshold for "this track has a tempo we act on" — the effects drawer's BPM badge today, tempo-synced Echo (#560) and rhythm-anchor selection (spec 008 Decision 3) next. It closes the tuning question the 2026-07-24 entry below left open. Spec 007 #559's planned `features/tempo/` module with its own `TempoEstimator` + worker was **not** built: spec 008 milestone 2 (#568) already runs `RhythmExtractor2013` in the shared spectrogram worker and persists `{bpm, confidence, ticks, onsets}`, so #559 consumes that and adds only the shared judgement, a `Track.tempo` display copy, and the badge.
**Why (the value):** measured with real essentia under Vitest, deterministic across runs — the same numbers the browser harness produced, so accuracy claims about it are level-1 testable (see the 2026-07-24 essentia-under-Vitest entry in `kb/verification.md`). Confidence by fixture: click/swung/accelerando 3.77 / 3.47 / 3.64 (rhythmic throughout); `test-click-then-continue` **1.26** (16 accurately-clicked beats, then a non-percussive tail — a real performance); `test-arrhythmic-noise` **0.90**; `test-tone-long` and `test-burst-tail` exactly **0.00**. 1.1 is the midpoint of the only gap that matters. `RhythmAnalyser.fixtures.test.ts` now pins both sides with real analysis, so a retune past ~1.26 or below ~0.90 fails there rather than in a QA session. Still a judgement on two fixtures — human QA on real music owns the final number (spec 008 milestone 3), and the likely failure mode is rubato/ambient material landing near 1.1.
**Why (one constant, not per-consumer):** a badge that says a track has a tempo while the beat grid declines to render one is incoherent on a single screen. The threshold is a product statement, not an implementation detail of either consumer.
**Why `features/rhythm/tempo.ts`, not `features/tempo/`:** with no estimator and no worker left to own, a feature directory named for them would hold one constant and three predicates. The shared judgement lives beside the analysis that produces the numbers it judges.
**Also settled:** the scalars ride on the track record (`Track.tempo`, persisted with the project via `StoredProject.tracks`) as the _display_ copy, written by a non-undoable `SET_TRACK_TEMPO` in `SET_INSTRUMENT`'s shape; the `rhythms` store row stays the analysis round-trip. A reloaded project therefore renders the badge without waiting on a per-track store read, and no new `TRACK_DATA_STORES` entry was needed.
**Source:** Issue #559, PR #581; supersedes the "unresolvable from these numbers alone" caveat in the 2026-07-24 entry below (the caveat was right — this resolves it with a measured midpoint plus a pinning test, not by picking off the clean-fixture data).

## 2026-07-25 — Melody's nested-restore bug is fixed too; a persisted row's read is part of adding the store, not a follow-up

**Decision:** `useSpectrogramCache`'s melody restore now reads `storedMelody` independently of the spectrogram row, via a `restoreOrExtractMelody()` called from both branches — closing the "known, unfixed instance" the rhythm entry two below deliberately left open. Both helpers share a `refreshEntry()` closure, because `setMelody`/`setRhythm` mutate the cached entry in place and the no-spectrogram branch has already handed React that same object.
**Why:** deferring it was scope discipline on a rhythm milestone, not a judgment that the melody case was tolerable — and the deferred cost turned out to be the larger of the two. Melody re-extraction is ~10s of TF.js (measured: a 2-second fixture went 2.7s → 13.2s), it runs on the _shared_ spectrogram worker so it also delays every spectrogram and preview analysis queued behind it, and it repeats on every single load for as long as the spectrogram row stays missing. Nothing reports it: analysis runs, the cache updates, IndexedDB persists — the only symptom is a load that is quietly always slow.
**Generalizes to:** every persisted per-track store; see CLAUDE.md, "A restore path must read each persisted row independently".
**Source:** PR #579; the same class as PR #577's `/code-review` finding (rhythm entry, two below).

## 2026-07-25 — Crush drives its character parameter deliberately; the effects-hash widening migrates in two halves, at the data-entry boundary

> **Partly superseded** (2026-12-26): the effects-hash migration is removed. The chain order, the hash field order, the chain field and `CRUSH_MAX_WET` stand.

**Superseded in part** — see the chain-order entry at the top of this file. Two things below are out of date: the chain order (`crush → space → echo → tone` is now `crush → tone → echo → space`), and the last sentence of the hash-migration paragraph, whose `LEGACY_EFFECT_ORDER` is now `HASH_FORMATS` and whose recipe has changed (the current format is listed alongside the legacy ones, and the amount layout lives in its own `HASH_FIELD_ORDER`). The rest — the two-halves boundary, `withDefaultEffectAmounts`, normalizing where persisted data enters, unrecognized-shape-reads-as-stale, `CRUSH_MAX_WET` — stands.

**Decision:** Spec 007 milestone 2's Crush macro (`'crush'` first in `EFFECT_ORDER`, `crush → space → echo → tone`) maps amount → **bit depth** (16 → ~3, exponential) plus wet — i.e. it drives a _character_ parameter, which spec 004's #492 rule said macros don't do ("mix params mapped, character params fixed constants"). The rule's real content is narrower than its wording: don't drive a character param whose change is _destructive or asynchronous_. `Tone.Reverb`'s decay regenerates the impulse response asynchronously (silent until ready, #489) and `FeedbackDelay`'s delayTime pitch-warps the echoes when ramped; `BitCrusher`'s `bits` is a plain `Param` that ramps cleanly, and bit depth _is_ the timbre the macro exists to change. Spec 007 Decision 5 already amends the same rule for tempo-synced Echo ("fixed _during_ interaction; discrete commits may snap them") — these are two instances of one clarification, not two exceptions.
**`CRUSH_MAX_WET` is 0.8, not 1.0** — deliberately, and not merely to match Space. `Tone.BitCrusher` connects its worklet inside `ToneAudioWorklet`'s async `addAudioWorkletModule(...).then(...)` (`onReady`), so between constructing the node and that promise resolving, the _wet_ path passes no signal at all; at wet 1.0 the crossfade has simultaneously attenuated the dry path to nothing, so the first activation in a session briefly, audibly silences the track. Same "silent until ready" hazard as #489's reverb IR, reached by a different mechanism (rule for new effects: CLAUDE.md). Caught by `/code-review` on PR #578, not by any test.
**Hash migration — two halves, one boundary.** Widening `EFFECT_ORDER` widens `hashEffectAmounts`, and _both_ sides of the staleness comparison can predate the new macro: the persisted spectrogram's hash **string** (`"a:b:c"`, handled by `normalizeEffectsHash`) and the project record's own `effects` **object**, which literally has no `crush` key at runtime whatever its type says (handled by `withDefaultEffectAmounts`, which every read of a stored amounts object now goes through — hashing, signal seeding, the reducer, undo/redo sync, where it would otherwise write `undefined` into a signal). Fixing only the string half still re-analyses every track. Two further properties are load-bearing: normalization happens where persisted data _enters_ (`useSpectrogramCache`'s `loadOrAnalyse`), **before** `restore` stamps the in-memory entry — normalizing at the `===` alone would merely defer the mass re-analysis to the next mount, since the entry would carry the legacy hash forward; and an _unrecognized_ hash shape is returned unchanged, so it reads as stale and re-analyses, because guessing wrong about an unknown format would show wrong pixels indefinitely. `normalizeEffectsHash`'s `LEGACY_EFFECT_ORDER` is the one place the next widening (#560's echo sync, #561's transform params) teaches the next format.
**Source:** Issue #558 (spec 007 milestone 2), PR #578 and its `/code-review`; `specs/007-musical-effects.md` Decisions 5 and 6.

## 2026-07-25 — The `rhythms` row carries `bpm`/`confidence` too, not just the arrays; the shared rhythm module ships in spec 008, not #559

> **Partly superseded** (2026-12-26): the database version and upgrade note no longer apply; the row's fields stand.

**Decision:** spec 008 milestone 2's `rhythms` IndexedDB store (`DB_VERSION` 4, keyPath `trackId`) persists all four fields — `{bpm, confidence, ticks, onsets}` — rather than the `{trackId, ticks, onsets}` the issue and spec Decision 1 specified, which assumed spec 007 #559 would put the scalars on the track record. Separately: because #559 was still unstarted when this shipped, the shared one-call analysis module (`features/rhythm/RhythmAnalyser.ts`, `RhythmExtractor2013` + `OnsetRate` in the existing spectrogram worker) ships here and #559 should consume it instead of re-running the extractor (comment posted on #559).
**Why:** the scalars-on-the-track-record plan exists so project-list loads don't carry bulk — two numbers aren't bulk, and the arrays they'd travel with are already out of the project record. Without them in the row, a restored track has ticks and onsets but no confidence, and milestone 3's `selectRhythmAnchor` gates precisely on confidence — so anchor selection would be blind to every track it had merely loaded rather than analysed this session. When #559 lands, its track-record copy is the display copy (drawer BPM readout); this row stays the analysis round-trip. The two can't disagree meaningfully — both come from the same single extractor call.
**Also:** the restore path reads the rhythm row **independently of the spectrogram row**, not nested inside it (`/code-review` on PR #577). The two are written by separate fire-and-forget promises and the megabyte-scale spectrogram write is far likelier to fail on quota than the kilobyte rhythm one; gating the small read on the large row's presence discarded a good rhythm row and re-ran the multi-second essentia pass on every load, forever. `storedMelody` still has that nested shape — a known, unfixed instance of the same class, left alone rather than widening a rhythm milestone into melody's behavior. (**Fixed** in PR #579 — see the melody entry at the top of this file.)
**Not done — `blocking()` on the DB upgrade:** the 3→4 bump makes the missing `blocking()` handler reachable again (a tab holding the old connection blocks the upgrading tab's `openDB` indefinitely, hanging every storage call silently; `blocked()` only logs). Adding one now cannot help _this_ bump — the tab holding the stale connection is running the old build without the handler — and what it should do when it does fire (close and reload, interrupting a live session, vs. warn and wait) is a product call. Flagged for a future decision, not fixed as a review fix.
**Source:** Issue #568 (spec 008 milestone 2), PR #577 and its `/code-review`; `specs/008-rhythm-visualization-runway.md` Decision 1.

## 2026-07-24 — Onset extraction: essentia's `OnsetRate`, not `SuperFluxExtractor`; RhythmExtractor2013's `ticks` track real tempo drift and extrapolate one beat past the last detected click

**Decision:** Spec 008 milestone 1's onset-quality shape validation (`e2e/zzz-rhythm-eval.spec.ts`, scratch/gitignored, run against a real Chromium via the Vite dev server) picks essentia's `OnsetRate(signal)` over `SuperFluxExtractor(signal, ...)` for the onset (nuance-layer) extraction — the opposite of SuperFlux's usual reputation as the more sophisticated onset detector.
**Why (empirical, on the click/swung/accelerando/clicks-then-continue/arrhythmic-noise fixtures, spec 008 M1):**

- **Exact-count match on every rhythmic fixture:** `OnsetRate` found exactly the ground-truth onset count on `test-click-120bpm.wav` (32/32), `test-click-120bpm-swung.wav` (64/64), and `test-click-accelerando.wav` (32/32). `SuperFluxExtractor` undercounted by exactly one on all three (31/32, 63/64, 31/32) — in every case the **first** onset (at or near t=0) was silently dropped, a systematic edge effect (the flux-based algorithm needs a "before" reference frame it doesn't have at the very start of a signal), not a one-off.
- **Timing accuracy:** `OnsetRate`'s detected onsets sit ~10–20 ms from ground truth (e.g. swung fixture: detected 0.290s vs. true 0.310s, Δ−20ms); `SuperFluxExtractor`'s sit further off at a more consistent ~30ms (e.g. same click: detected 0.279s vs. true 0.310s, Δ−31ms) — SuperFlux is both less accurate and has a larger, more uniform latency bias.
- **The clicks-then-continue fixture (`test-click-then-continue.wav`, 16 real clicks then a continuous non-percussive tone) is the decisive case:** `OnsetRate` returned exactly 16 onsets — zero false positives once the clicking stopped, the exact "honest degradation" the spec's Decision 5 (phantom rungs) depends on. `SuperFluxExtractor` returned 18 — the 16 real ones plus two spurious onsets, one right at the click/tone transition boundary (7.529s) and one right at the file's tail (17.485s, a boundary/edge artifact near the very end of the buffer). A SuperFlux-backed onset layer would have hallucinated ticks during the "audio continues, beats stop" case this fixture exists to prove honest about.
- **Both extractors degrade correctly on pure noise** (`test-arrhythmic-noise.wav`): each returns essentially one spurious low-confidence onset near t=0 and nothing else — no meaningful difference there.
- **API shapes** (essentia.js 0.1.3, from the bundled `core_api.d.ts`, not guessed): `RhythmExtractor2013(signal, maxTempo=208, method='multifeature', minTempo=40) → {bpm, ticks, confidence, estimates, bpmIntervals}`; `SuperFluxExtractor(signal, combine=20, frameSize=2048, hopSize=256, ratioThreshold=16, sampleRate=44100, threshold=0.05) → {onsets}`; `OnsetRate(signal) → {onsets, onsetRate}`. All three vector-typed outputs (`ticks`, `onsets`, etc.) are essentia `VectorFloat` handles — convert with `essentia.vectorToArray(...)`, matching #557's finding for `RhythmExtractor2013`.
  **Also found — `RhythmExtractor2013`'s `ticks` are a real beat _tracker_, not a fixed grid, and extrapolate past the last real beat:**
- On the swung-click fixture, `ticks` found ~32–34 beats (the quarter-note pulse), not 64 — confirming `ticks` gives the _categorical_ beat grid (what a listener taps), while onset extraction is needed separately for the nuance layer (swing/push) — directly validating spec 008's Decision 1 architecture (ticks → induced grid, onsets → per-track ticks).
- On the accelerando fixture (100→140 BPM), `ticks`' inter-beat intervals _smoothly track the real tempo drift_ (decreasing from ~0.58s to ~0.42s across the file, matching the fixture's actual ramp) rather than reproducing a single global average BPM — confirms `induceBeatGrid` (spec 008 milestone 3) can regularize from `ticks` directly for a genuinely accelerating track, not just a steady one. Confidence on the accelerando fixture (3.67) was **not** degraded relative to the steady click fixture (3.71) — tempo drift alone doesn't hurt essentia's confidence estimate.
- On every click-based fixture, `ticks` contains **exactly one more entry than the true click count**, and that extra tick lands _after_ the last real click, at roughly one inter-beat-interval past it (e.g. click-120bpm: last real click at 15.500s, last two ticks at 15.534s and 16.045s/16.556s beyond it) — essentia's own beat tracker already extrapolates one beat into "no more input," a real precedent for spec 008 milestone 6's phantom-rung continuation, not something to be surprised by when `ticks.length !== numRealClicks`.
- Tick jitter magnitude on the steady click fixture: consistently 23–34ms of positive lag relative to the true click time (not centered on zero — the tracker lags, it doesn't lead), i.e. well inside the spec's ±70ms per-tick tolerance, with the jitter itself varying by only about ±5ms frame-to-frame.
  **Confidence behavior — a caution for the shared anchor-selection/echo-sync threshold (spec 008 Decision 3 / spec 007 #560):** confidence was 3.71 (click), 3.43 (swung), 3.67 (accelerando) for fixtures that are rhythmic for their _entire_ duration, but only **1.26** for `test-click-then-continue.wav`, which has 16 real, accurately-clicked beats — just for less than half the file's duration, with a non-percussive continuation after. Pure noise (`test-arrhythmic-noise.wav`) scored 0.90 — uncomfortably close to that 1.26. **A confidence threshold picked only from the "clean click for the whole file" data (~3.4–3.8) would likely exclude a legitimately good but partial-duration rhythmic performance, and a threshold picked too low to include it risks not clearing pure noise.** This is exactly the kind of tuning judgment call flagged for QA (spec 008 milestone 3), not something to hardcode from this single session's numbers.
  **Source:** Issue #567 (spec 008 milestone 1); `e2e/zzz-rhythm-eval.spec.ts` (scratch, gitignored); `node_modules/essentia.js/dist/core_api.d.ts`.

## 2026-07-24 — Transform library: `signalsmith-stretch` selected outright; both BitCrusher and the stretch node render correctly offline

**Decision:** `signalsmith-stretch` (MIT, npm 1.3.2) is spec 007's pitch/time transform library — the primary candidate passed the M1 evaluation gate (Decision 3) cleanly, so `soundtouchjs` (LGPL fallback) and `rubberband-web` (GPL last resort) were never evaluated. `Tone.BitCrusher` is confirmed safe for `renderTrackOffline.ts`'s manual `Tone.OfflineContext` — Decision 5's Chebyshev/pure-math fallback is **not needed** for the Crush macro (M2).
**Why (empirical, `e2e/zzz-transform-eval.spec.ts`, scratch/gitignored, run against a real Chromium via the Vite dev server — not mocked, not unit-tested):**

- **BitCrusher offline:** renders non-silent, non-identical-to-dry, finite output on a fresh `Tone.OfflineContext(1, duration, sampleRate)` (dry RMS 0.354 vs. crushed RMS 0.360 on a 440 Hz/1 s tone at `bits: 4`) — the worklet processes correctly offline, settling Decision 5's open question.
- **signalsmith-stretch API shape**, confirmed by direct source read (`node_modules/signalsmith-stretch/SignalsmithStretch.mjs`): `await SignalsmithStretch(audioContext, options)` resolves an `AudioNode`; on the first call it tries `new AudioWorkletNode(ctx, key, options)`, and on failure (module not yet registered) falls back to `ctx.audioWorklet.addModule(blobUrl)` using an **inline `Blob` URL it constructs itself** — no network fetch of a separate worklet file, so it works identically offline and needs no static-asset wiring. Then `await stretch.addBuffers([Float32Array, ...])`, `await stretch.schedule({active:true, input:0, output:0, rate, semitones})`, `stretch.connect(destination)`, `await offlineCtx.startRendering()`. This works on both `Tone.OfflineContext` and a plain native `OfflineAudioContext` — settling Decision 3's dissent (the worklet-only packaging concern).
- **Quality gate**, fed through the app's real `analyseCQTFromAudioBuffer` (`CQTAnalyser.ts`, dynamically imported unmodified in-browser): +12 semitones on a 440 Hz/1 s tone moved the CQT peak from bin 89 to bin 113 (**exactly** +24 bins, the 12-TET-exact expectation at 24 bins/octave); −12 semitones moved it to bin 64 (−25 bins, within the spec's ±2 tolerance). `rate: 0.5` (semitones: 0) produced `durationRatio ≈ 2.02` with the peak bin **unchanged** (binDelta 0) — duration doubles, pitch is preserved, as required. Output was finite (no NaN) in every case. Processing time: ~60–75 ms for a 1 s buffer (worklet init + render), on the same order as this repo's other offline-render costs.
  **Verification-infrastructure gotchas found while building the harness** (see `kb/verification.md` for the general patterns): the Vite dev server serves `/node_modules/<pkg>/...` and `/src/**/*.ts` (transpiled on the fly) directly, which is what makes a zero-committed-code browser evaluation harness possible at all — but a raw `node_modules` path bypasses Vite's dependency pre-bundling, breaking any package with CJS transitive deps (Tone's `automation-events`); and a module `Worker` constructed from a `Blob` URL cannot resolve root-relative (`/...`) dynamic-import specifiers, only fully-qualified (`http://localhost:5173/...`) ones.
  **Also found:** essentia's `RhythmExtractor2013` (`multifeature` and `degara` methods) returned `confidence: 0` — not merely low, exactly zero — on an early ~5 s/8-beat version of the click fixture, despite an accurate BPM (119.84 vs. 120 ground truth). Tiling the same signal to ~20 s made confidence jump to a normal-range value (3.4–3.8, essentia's typical 0–5.32 scale) with no change to accuracy. This was a **fixture-duration artifact of the confidence estimator**, not a signal-content or library problem — the committed `test-click-120bpm.wav` was sized to 32 beats (~15.5 s + 1.5 s tail) specifically so M3's confidence-threshold unit test has a real, non-degenerate value to assert against; a future short click/tempo fixture should not assume essentia's confidence is meaningful below roughly this duration. Real output shape: `{ bpm: number, confidence: number, ticks: Vector(len = beats+1), estimates: Vector(len = beats), bpmIntervals: Vector(len = beats) }` — `ticks`/`estimates`/`bpmIntervals` are essentia `VectorFloat` handles (`.size()`, not `.length`), not plain arrays; `PercivalBpmEstimator(signal)` returns just `{ bpm }` and agreed with `RhythmExtractor2013` to within 0.01 BPM on this fixture, a plausible-simpler fallback if M3 ever needs one.
  **Source:** Issue #557 (spec 007 milestone 1); `specs/007-musical-effects.md` (Decisions 3, 5).

## 2026-07-22 — TimelineRenderLoop's idle detection needs no explicit `isPlaying` flag; the recording track's own layout write can't follow the generic measure-before-write split

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** `TimelineRenderLoop` (spec 006 milestone 4, #541) replaces N per-track rAF loops with one shared loop: callbacks are partitioned into `normalCallbacks`/`bypassCallbacks` Maps at register/unregister time (not re-partitioned per frame), and a frame is judged idle — skipped with zero DOM access — when the phantom scroller's `scrollTop` hasn't moved and no normal callback's cheap `peekDirty()` reports a change; only a `bypassIdle` (recording) callback still runs on an otherwise-idle frame, since its buffer must accumulate every tick regardless of anything else. The design deliberately has no explicit `isPlaying` signal in that idle check: `useScrubberGeometry.ts`'s `getTimelinePadding` sets `.timeline`'s `paddingTop` to the runway's `runwayLengthPx` (1800px in the active preset) unconditionally, inflating the phantom scroller's scrollable range far beyond any real audio content — so `phantom.scrollTop` is guaranteed to change on (almost) every frame of ordinary playback (`useScrubberScroll.ts`'s `setScrollPosition`), making scroll-change detection alone a reliable proxy for "something is happening." (Verified during `/code-review`: a "melody-overlay glow freezes during ordinary playback" finding, reached independently by three review angles, was investigated and refuted specifically because of this guaranteed padding — don't re-flag it without checking `runwayLengthPx` first, and do re-open it if a future preset ever makes `runwayLengthPx` small enough that a short project's `maxScrollTop` can hit 0.)
Separately, the recording track's own `container.style.height`/`marginBottom` writes must happen _before_ reading its own `offsetTop` (`getContentOffsetTop`) within the same frame — the generic "all measures (reads) before any writes" phase split doesn't hold for this one pair, because `.timeline__track` is a CSS grid item with `align-items: end` sharing its row with every other track: growing the recording track's own height moves its own `offsetTop` whenever it isn't the row's tallest item. Reading `containerTop` before writing height (the split's natural first interpretation, and what shipped initially) reintroduced a one-frame-stale position bug the pre-#541 code's own comment had explicitly fixed. The recording callback's `measure()` phase now performs the write-then-read pair internally, documented as a deliberate, scoped exception — safe because there is only ever one recording track and no other callback's measure phase depends on it.
**Why:** Both were caught by `/code-review` (multiple independent finder angles converging on each), not by initial implementation or by the milestone's own new e2e tests — neither is visible from a single measure/write frame in isolation, only from reasoning about cross-frame state or the specific CSS layout model. A companion bug shipped the same way: a `noteCount` idle-check sentinel initialized to `-1` permanently defeated idle detection for any zero-melody-note track, because the only code path that would ever clear it (`writeMelodyOverlay`) never runs when there are no notes. General shape: a sentinel meant to mean "never yet observed" must not collide with what the idle check is comparing it against once real data settles to its own rest state (here, `0`) — initializing a "not yet drawn" sentinel to a value the data can legitimately reach defeats the sentinel for exactly the inputs that reach it.
**Source:** Issue #541 (spec 006 milestone 4); `/code-review` on PR #550.

## 2026-07-22 — Spectrogram cache lifecycle: `totalFrames` stored explicitly; `releaseFrames` stays spread-based, not in-place, because entries are held by reference

**Decision:** `SpectrogramData` (spec 006 M3, #540) gains an explicit `totalFrames` field, set once by `CQTAnalyser.analyseCQT` and round-tripped through `SpectrogramStoreData` (with a derived-from-`duration`/`timeResolution` fallback for rows persisted before this field existed). `Spectrogram.tsx` reads it directly instead of deriving frame count from `duration`/`timeResolution` (which only ever matched `frequencyFrames.length` because the single current CQT analysis path happens to use the same formula — an invariant nothing enforced) or from `frequencyFrames.length` itself (which becomes `0` once `SpectrogramCache.releaseFrames` empties it post-persist to bound memory). `releaseFrames` itself stays spread-based (`{...entry.data, frequencyFrames: []}`, producing a new object) rather than mutating `entry.data.frequencyFrames` in place, even though in-place mutation would eliminate `useSpectrogramCache.ts`'s `releaseFramesAndSync` resync closure and an order-sensitive assertion in `effectsRefresh.test.ts`.
**Why:** `SpectrogramCache.setEntry`/`restore` store the caller's `data` object by reference, uncloned — a caller can hold and reuse the same object elsewhere (`cacheLifecycle.test.ts` does exactly this, reusing one `SpectrogramData` fixture across two separate `restore()` calls). Mutating `frequencyFrames` in place inside `releaseFrames` would silently empty that shared object for every other holder, not just the cache's own copy — a real, code-review-verified aliasing hazard, not a hypothetical one. The resync closure this design forces on 2 of 3 call sites is the accepted cost of treating `SpectrogramData` as caller-owned rather than cache-owned; don't "simplify" `releaseFrames` to mutate in place without also making the cache own (clone) its `data`.
**Source:** Issue #540 (spec 006 milestone 3); code review on PR #547.

## 2026-07-22 — WorkletAnalyser's CQT kernel is cached by sample rate at module scope; consumer-tracking on the shared destination-tapped instance deferred until a second consumer exists

**Decision:** `WorkletAnalyser.enableCQTAnalysis()` (spec 006 milestone 5, #542) looks up a serialized CQT kernel from a module-level `Map<sampleRate, SerializedCQTKernel>` cache instead of recomputing it (`computeKernel` + `serializeKernel`) on every call — the kernel depends only on sample rate, constant for a session, but `useScrubberScroll`'s play/pause effect constructs a new `FrequencyVisualizer` (hence calls `enableCQTAnalysis`) on every playback toggle. Because the cached kernel's arrays are also handed to `postMessage`'s Transferable list, `sendCQTConfig` clones them (`.slice()`) before each send (CLAUDE.md, "A cached Transferable payload must be cloned..."). Separately, `enableCQTAnalysis`/`disableCQTAnalysis` still have no consumer tracking — whichever caller disables CQT last turns it off for every holder of the shared instance — left undone deliberately: only one consumer (`useScrubberScroll`) uses the destination-tapped instance for CQT today, so refcounting would be speculative infrastructure for callers (`OnsetDetector` #485, spec 005's live pitch) that don't exist yet. Documented via a comment on `enableCQTAnalysis` rather than built now.
**Why:** kernel computation is ~225 bins' worth of trig calls (~1M) plus ~4MB of serialization per call — cheap once per session, wasteful on every play/pause click (confirmed via `/code-review`, three independent finder angles converging on the same cost). Deferring refcounting follows CLAUDE.md's Working Defaults ("don't design for hypothetical future requirements") — the risk is real and documented but not yet reachable; build it when the second consumer actually lands.
**Source:** Issue #542 (spec 006 milestone 5), `/code-review` findings.

## 2026-07-22 — `work-issue` ships the PR right after the feature commit; code review moves to a human-gated pause after that

**Decision:** Reordered `work-issue`'s Commit/Review/Pay-back/Ship steps to Commit → Ship (open the PR) → Review (wait for a human to run `/code-review`, then address findings in a separate commit) → Pay back (`/kb write`, its own commit). CLAUDE.md's Working Defaults and Pull Requests sections updated to match — PR creation is no longer gated on running `/code-review` first.
**Why:** `/code-review` has `disable-model-invocation` set (`kb/environment.md`, 2026-07-21) — the agent can never trigger it, only a human typing `/code-review` can. The prior order (review, then ship) implicitly assumed the agent could run review itself before opening the PR; under the real gate that would block PR creation forever. Shipping right after the feature commit keeps `work-issue` able to deliver a PR autonomously, while review still lands as its own commit on the same branch once a human actually runs it — the three-commit shape (feature → review fix → KB) is unchanged, only the step order around it.
**Source:** `.claude/skills/work-issue/SKILL.md`, `CLAUDE.md` (Working Defaults, Pull Requests), `kb/environment.md` (2026-07-21).

## 2026-07-22 — Spectrogram stats bridge is a module-level singleton, not an AudioService-injected instance; `SpectrogramCache.setEntry` is its single write chokepoint for per-track data

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** `SpectrogramStats` (spec 006 milestone 1, #538) is instantiated once as a module-level `export const spectrogramStats = new SpectrogramStats()` in its own file, imported directly by `SpectrogramCache.ts`, `Spectrogram.tsx`, and `FrequencyVisualizer.ts` — not constructed by `AudioService` and threaded through constructors/props to those call sites. Per-track tile/frame byte counts and analysis timing are recorded from one place, `SpectrogramCache.setEntry` (every path that lands tiles — fresh analysis, IndexedDB restore, effects-refresh commit — converges there). `SpectrogramCache.analyse()` calls a paired `recordAnalysisStart(trackId)` that returns a token, threaded through to `setEntry`/`recordEntry`, so a genuinely concurrent second `analyse()` for the same track (an effects commit landing mid-analysis, `useSpectrogramCache.ts`'s documented re-entry case) can't consume or clear the other call's pending start — a mismatched or absent token reports `analysisMs: 0` rather than corrupting the wrong call's timing. `restore()` and effects-refresh's direct `setEntry` calls pass no token at all, so their own `analysisMs` reads 0 — but their `firstTileMs` is _not_ 0 when a prior entry exists for that track: it's preserved from the original analysis (`this.tracks.get(trackId)?.firstTileMs ?? elapsedMs`), which is exercised today by the effects-refresh flow (upload → dry analysis → later effects commit re-enters `setEntry`), not merely anticipatory for spec 006 M2's chunked deliveries.
**Why:** The counters this milestone needs (`windowReads`, `drawCalls`) are incremented from plain module-level functions in `Spectrogram.tsx` (`getCanvasWindow`, `drawTilesFrame`) that have no service-instance access without significant prop-drilling through several draw functions' parameter lists, for a DEV-only accounting sidecar with no reactive/UI consequence — the signal-ownership pattern used elsewhere in this codebase (one owning service, bridge hooks translate to React) is overkill here since nothing renders from this state. A single chokepoint (`setEntry`) for the byte/tile-count accounting means spec 006 M2 (progressive/chunked analysis) can call `recordEntry` incrementally per chunk without new wiring. This session's own manual self-review (substituting for `/code-review`, gated to human invocation) found the untokened first draft's trackId-keyed `Map<TrackId, number>` genuinely corruptible: two concurrent `analyse()` calls for one track is a real, reachable path in this codebase, not just a theoretical one — the token was added in response. That self-review is itself the kind of substitution the 2026-07-22 process-reorder entry above (and `kb/environment.md`'s corrected 2026-07-21 entry) now says not to do; this entry's fixes stand on their own merits (verified independently, not just asserted), but the review that found them predates that correction.
**Correction (2026-07-22, #539):** the token was still consumed (its pending-start entry deleted) on the _first_ `recordEntry` call that matched it, on the (then-true) assumption of one `recordAnalysisStart` per one `recordEntry`. Spec 006 M2's chunked deliveries broke that: `recordEntry` fires once per chunk plus once for the final result, all with the same token, so the first (intermediate) delivery silently consumed it and every later one — including the terminal, `analysisComplete: true` commit whose timing was the actual point — reported `analysisMs: 0`. Missed by this session's own self-review, caught by `/code-review` on #539; see that entry below for the fix (consumption now gated on `analysisComplete`, not on first match).
**Source:** Issue #538 (spec 006 milestone 1).

## 2026-07-22 — Progressive cache writes need the entry to carry its own completion state and to close superseded tiles on every overwrite, not just on invalidate

**Decision:** `TrackSpectrogramEntry` (`SpectrogramCache.ts`) gained `analysisComplete: boolean`, plus a `subscribeToEntry`/per-track listener registry — a consumer that finds an already-cached-but-incomplete entry (one it didn't itself start analysing) can keep listening instead of adopting a permanent stale snapshot. Separately, `setEntry` now closes any of the previous entry's `ImageBitmap` tiles the new `tiles` array doesn't reuse by reference, rather than leaving that only to `invalidate`/`invalidateAll`.
**Why:** Before progressive/chunked analysis (#539), every write to `entries` was a single atomic commit that only ever happened after full success — no consumer needed "final vs. partial," and no overwrite ever discarded live tiles before a track was fully re-analysed. Chunking broke both assumptions at once: `appendChunk` now writes real, partial state into the cache _during_ analysis, so (a) a component remounting mid-analysis silently adopted that partial entry as final, freezing its UI on incomplete tiles indefinitely, and (b) a worker-error fallback replacing those partial tiles wholesale leaked the discarded `ImageBitmap`s, since nothing had ever needed to close tiles outside deletion before. Neither was caught during implementation — both surfaced only via `/code-review`, the same session as the `analysisMs` correction above: an "every write is atomic and complete" invariant an unrelated design change (progressive delivery) silently broke, with no test covering either failure mode until review added one.
**Source:** Issue #539 (spec 006 milestone 2), review-fix commit.

## 2026-07-21 — Input monitoring resets to off on every mic close, not just page reload

**Decision:** `MicrophoneService.close()` (spec 005 milestone 3, #524) always tears down monitoring (`disableMonitoring()`) as part of closing the mic, and `RecordingService` mirrors that into its `isMonitoring` signal at every one of its three `microphone.close()` call sites (`closeMicrophoneAndResetMonitoring()`). Practical effect: the user must re-enable monitoring after every recording take (stop or cancel), not just after a page reload.
**Why:** The spec (Decision 3) only specifies "off by default each session (no persistence)" — ambiguous between "once per page load" and "once per mic-open cycle." Resetting on every close is the simpler reading (no need to track "was monitoring on before this arm" across the mic's open/close lifecycle) and the safer one (an audio routing that silently persists across an unrelated take is a stronger footgun than an extra tap). Recorded as an assumption in the PR, not a settled product decision — spec open question 4 already flags this exact ambiguity for on-device QA to resolve; if QA finds users re-enabling every take is annoying, the fix is to stop resetting on close (keep the flag, only clear the Tone-graph connection) rather than adding persistence.
**Source:** Issue #524 (spec 005 milestone 3).

## 2026-07-21 — Recording moves into a bottom-sheet drawer; UI locks gate on the local trigger state, not the service signal it schedules

**Decision:** `RecordingBottomSheet` (spec 005 milestone 2, #523) joins the mixer/lyrics/effects sheets — the toolbar mic button (`FloatingToolbar`) now only opens/closes it, and arming (the old direct arm→count-in toggle) moved to the drawer's own Record/Stop control. Every "is the recording lifecycle locked" check this milestone added — the mic toggle's `disabled`, the drawer's `showClose` — reads `Workstation`'s local `isCountingIn`/`isRecording` state (or a value derived from it), never `RecordingService.isTransportLocked()` directly.
**Why:** `isTransportLocked()` is `recordingState === 'recording' || isCountingIn.value` — both are service signals only written inside `useCountIn`'s effect, and that effect calls `recording.startCountIn()` only _after_ `await recording.prepareMicrophone()` resolves. Workstation's own `setIsCountingIn(true)` (the drawer button's click handler) fires synchronously, before that await starts. Gating a lock-dependent control on `isTransportLocked` therefore leaves it live for the real (if short) mic-permission window between "user pressed Record" and "the service caught up" — here, that meant the drawer's close control and the toolbar toggle stayed clickable long enough to close the drawer mid-arm. `isRecordingLocked` (`isRecordingActive || isCountingIn`, `isRecordingActive` from `recording.recordingState !== 'idle'`) doesn't have this gap: `recording.arm()` runs synchronously in the same handler as `setIsCountingIn(true)`, so both flip together. General shape: when a UI trigger sets local state that an effect later mirrors into a service signal via an async operation, gate other UI on the local state (or a value derived from it in the same synchronous handler), not on the mirrored signal — the signal lags by exactly the async operation's duration. Caught in self-review, not `/code-review` (gated to explicit user invocation, not usable by the agent on its own — `kb/environment.md`) — fixed before the review-fix commit landed.
**Source:** Issue #523 (spec 005 milestone 2).

## 2026-07-21 — Spectrogram effects-refresh: per-hook debounce scheduler; render current effects whenever they're non-default, never assume dry

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** `useSpectrogramCache` (spec 004 M6, #494) owns one `EffectsRefreshScheduler` instance per hook call (i.e. per rendered track), created lazily via a ref rather than as a shared cross-track singleton on `AudioService`. The scheduler debounces `schedule()` calls per track and tracks a monotonic request ID so a slower in-flight render/analyse pair from an older commit can never overwrite a faster newer one (`isSuperseded` checked after each await). Separately, every code path that has _no prior spectrogram entry to compare a hash against_ (a fresh track's first-ever analysis, and a stale-on-load correction) renders through `renderTrackOffline(audioBuffer, effects)` whenever `effects` is non-default — it never assumes "no entry yet" implies dry.
**Why:** A per-hook scheduler needs no cross-component signal plumbing to get a refreshed tile set back into the rendering component's state — the same hook instance that schedules the refresh also owns the `setEntry` React state that drives the canvas, so `onRefreshed` just re-reads the cache and sets state directly (workflows-not-reactive-chains, `CLAUDE.md` Design Principles). The "never assume dry" fix closes a real race: a track's mount-time dry analysis takes real time (worker-based CQT pass), during which a fast user can commit an effect change before it resolves — the hook's effect re-runs (aborted via `cancelled`), lands back in the "nothing cached anywhere" branch, but with non-default `effects` this time. Assuming that branch is always dry (true only at upload time, not after an aborted-and-restarted mount pass) would persist a dry-rendered spectrogram tagged with a hash claiming it matches the committed effects — silently wrong on next load's hash check. Caught in code review before shipping, fixed with a red-then-green regression test.
**Source:** Issue #494 (spec 004 milestone 6).

## 2026-07-21 — One user gesture, one dispatch: multi-field changes need a combined reducer action

> **Superseded** (2026-12-26): one gesture is now one `edit()` call, which may hold several commands.

**Decision:** `useChannelControls.cycleState` (follow-up to #493, persisting volume/mute/solo) dispatches a single `SET_TRACK_MUTE_SOLO` action carrying both fields for every leg of the on→solo→mute→on cycle, including the solo→mute leg where both fields actually change. There is no separate `SET_TRACK_MUTE`/`SET_TRACK_SOLO`.

**Why:** The first version dispatched `SET_TRACK_SOLO` then `SET_TRACK_MUTE` as two calls for the solo→mute leg. `useUndoReducer` pushes one undo-stack entry per `dispatch` call, so one click became two undo steps — a single Undo only reversed the mute half, landing on an intermediate on/on state instead of back at solo. Caught in code review before shipping. The general rule: when one user gesture changes more than one persisted field together, it must be one reducer action (and one dispatch), not one action per field — otherwise undo granularity silently stops matching gesture granularity. `SET_TRACK_EFFECT` and `SET_TRACK_VOLUME` don't need this (each ever changes exactly one field per gesture).

## 2026-07-21 — Undo/redo signal-sync effects must diff against the last value the effect itself saw, not the live signal

**Decision:** `useTrackControlsSync` (spec 004 M5 #493, generalized to volume/mute/solo in the same-day follow-up) — the effect that pushes a track's persisted per-control values back into the live per-track signal after undo/redo — keeps a `Map<TrackId, {effects, volume, mute, solo}>` of the last value it itself observed for each field, and only pushes to the signal when the _persisted_ value differs from that last-seen value. It never compares against the live signal's current value. Effects (an object) diffs by reference; volume/mute/solo (primitives) diff by equality — same technique, different comparator. (**Updated 2026-07-27, `/harness-audit`:** the map has one entry per synced field, `SyncedControls` — `effects, echoSync, tempo, volume, mute, solo` — as `echoSync` and `tempo` were added for tempo-synced Echo (#560/#582); the diff mechanism itself is unchanged.)

**Why:** Comparing against the live signal seemed natural (`if (signal.value !== persisted) sync`) but races with any in-progress interaction: `projectPageReducer`'s other actions (`DELETE_TRACK`/`MOVE_TRACK` reindexing, `SET_INSTRUMENT` from background classification) rebuild every `Track` object on every dispatch, but pass unrelated fields through unchanged (by reference for the nested `effects` object, by value for volume/mute/solo — `{...track, index: i}` never touches either). Diffing against the live signal meant _any_ unrelated tracks-array change re-pushed the last-committed value into every track's signal, clobbering a slider drag still in progress on a different track. Only the action that actually owns a field ever produces a new/different value for it, so last-seen-value diffing only fires on a genuine change (forward or reverse), never on unrelated churn. Caught in code review before shipping (red-then-green regression test) for effects first, then reused unchanged when volume/mute/solo were added. Generalizes: any effect syncing reducer-owned state back into a live signal for undo/redo should diff against its own last-observed value for that field, not against a signal a live interaction might be writing to concurrently.

## 2026-07-21 — Sparkle bursts decay from a note's onset, not a continuous shower; fixed hue, not track-colored

**Decision:** `simulateSparkles` (#484) fires a single decaying burst (~0.35s) anchored to a note's _onset_ (`note.startTime`) — a note held longer than that produces one burst near its onset and then nothing more until it ends, not a continuous shower for its whole duration. The burst's color is a fixed warm red-orange renderer constant, not derived from the track's own color.
**Why:** Spec 003 Q4 left the exact particle lifecycle and color unspecified on purpose (renderer constants, tunable without touching tested logic; feel resolved by the milestone 6 QA checklist). An onset-anchored decay reads as "the note hitting the line" (the welding-spark metaphor) rather than a sustained effect competing with the bars for the note's whole duration, and it's the simplest model that satisfies the "particles expire after max age" acceptance criterion directly. A fixed hue instead of track-coloring sidesteps two problems: the pinned-`Math.random` e2e color-assertion pattern (#21/#36) would otherwise have to account for sparkles too, and — found empirically while building this milestone's e2e test — the meter's translucent background already lets a track's own color bleed through it, so a track-colored sparkle would be materially harder to tell apart from that bleed-through in a screenshot-decoded check (`kb/verification.md`).
**Source:** Issue #484 (spec 003 milestone 5); revisit in milestone 6's human-QA checklist (spec 003 open question, "sparkle look").

## 2026-07-20 — Timeline track lift: one pointer-driven mechanism for fader focus, reorder drag, and edit mode

**Decision:** The timeline's lift/dim treatment is a single CSS mechanism (grouped selectors in `Timeline.css`: lifted → `z-index: 1`, others → `opacity: 0.5`) shared by the mixer focus effect and edit mode; the class names stay distinct because the states have different owners. Focus begin/end is **pointer-lifecycle-driven**: `pointerdown` (primary button only) → `pointerup`/`pointercancel`/`lostpointercapture` → unmount cleanup as last resort; reorder drags participate via an effect on dnd-kit's `isDragging` in `Mixer.tsx` (an effect, not `DndContext` callbacks, because only the effect's cleanup fires when the mixer unmounts mid-drag). The lift wins over mute — interacting with a muted channel reveals its track for the duration, extending #515's edit-mode principle. Keyboard volume changes deliberately get no lift (no reliable release event; the pre-fix behavior left keyboard focus stuck). `focusSignals` stays a membership set, not a refcount — at most one live gesture per track is the documented assumption; overlapping multi-touch gestures may drop the lift early and self-heal on release. _(Numbering superseded the same day — a third tier was inserted between lifted and dimmed; see the entry below.)_
**Why:** The stuck-focus bug came from using Radix Slider's `onValueCommit` as the release edge — it never fires for a press-and-release without a value change (mechanism details: CLAUDE.md, "Radix Slider's `onValueCommit` is not a release event"). Code review then found the remaining stuck paths (unmount mid-press, right-click's swallowed pointerup) — each closed red-then-green. Unifying the CSS also changed edit mode's dim from 0.35/1.0 to the mixer's 0.5/0.9-base — deliberate, per the owner's "identical to the mixer" direction; the e2e guard is a named `MAX_DIMMED_OPACITY = 0.7` bound so a dim creeping toward the base opacity fails perceptibility instead of passing a bare comparison. _(Since String mode the tiers are `TIER_OPACITY` in `workstation/timelineTrackTier.ts`; the CSS selectors, rails and e2e constant are history.)_
**Source:** #515 follow-up tuning session (owner-reported stuck-fader bug, 2026-07-20).

## 2026-07-20 — Mixer reorder-drag adds a live third z-index tier; lift-wins-over-mute narrowed to the manipulated track only

**Decision:** While reordering a channel in the mixer, the timeline's paint order now updates live as the drag crosses other channels, instead of the dragged track alone staying lifted for the whole gesture. A new `focusSignals.dragTargetTrackId` signal (mirrors `focusedTracks`' getter/setter/reset shape) is set from `Mixer.tsx`'s `onDragOver` (dnd-kit's live `over.id`) and cleared from `onDragEnd`/`onDragCancel`/an unmount effect, all routed through one local `clearDragTarget()` — `onDragEnd`'s own clear is load-bearing, not defensive duplication, since a drop's final `onDragOver` reports a real target and nothing else nulls it before `onDragEnd` runs. `Timeline.css` gained a third tier — `.timeline__track--drag-target` (opacity 0.75, z-index 1) between `--foreground`/`--edit-active` (bumped 1→2) and `--background` (0); the runway rails bumped 2→3 to stay above the new ceiling. Separately, "lift wins over mute" was narrowed: only the track actually being manipulated (foreground) reveals when muted — a muted track that's merely the live drag _target_ (crossed, not manipulated) stays hidden rather than flickering into view for each row the drag transits.
**Why:** The dragged track sits opaque on top, so reordering z-index only among equally-dimmed background tracks would be invisible — an opaque top layer fully occludes whatever paints behind it regardless of relative order. The intermediate tier is what makes the live reorder actually visible: it steps from track to track as the drag crosses mixer rows. The mute-reveal narrowing was caught by two independent review finders converging on the same bug (a muted track flashing visible from a mere pass-over) — confirmed against a live reproduction (stashed the fix, ran the new e2e assertion, watched it fail, restored). Considered and rejected: switching the whole mechanism to `useSortable`'s per-item reactive `isOver` (confirmed present in the installed `@dnd-kit/sortable` build) to avoid the imperative multi-site clearing — would remove the duplication but requires re-verifying edge-case semantics (does `isOver` ever coincide with the dragged item itself, multi-item swap animations) with no concrete bug driving the change; deferred rather than risked. Also considered and rejected: unifying `focusedTracks`/`dragTargetTrackId`/`editModeSignals.activeEditTrackId` into one "emphasis" concept — real duplication (three structurally identical nullable-TrackId signals) but a large cross-cutting refactor; flagged for a future cleanup pass, not done reactively here.
**Source:** #516 follow-up ("can we make the z-index move while dragging", 2026-07-20).

## 2026-07-20 — Edit mode: mixer-focus-style visuals; channel-level mute/solo bypass with a −12 dB background dim

**Superseded** by the 2026-12-27 entry on the note at the beam: there is no edit mode, and focus changes nothing one hears.

**Decision:** Edit mode (spec 004) separates the active track with the same mechanism as the mixer-driven focus effect — opacity dim on background tracks plus a z-index lift, nothing else; the phase-1 scale/blur/box-shadow treatment (#490, #508) is gone. Sonically, `TrackService.setEditFocus(trackId|null)` bypasses mute/solo at the channel level and dims every non-active channel by `EDIT_FOCUS_DIM_DB` (−12 dB, ear-tuning deferred to on-device QA); the user's mute/solo/volume signals are never written, so exiting restores the mix exactly. Two guards shipped with it: `AudioChannel` snaps (never ramps) volume writes while its channel is muted, and the dim + mute/solo bypass live in **one** sync effect so the dim deterministically lands before the unmute; `Workstation` re-anchors edit mode to the newest remaining track when the edited track disappears.
**Why:** Owner direction (2026-07-20): every track stays visible while cycling layers, and muting is temporarily suspended so the edited track is always audible over a dimmed — not soloed-away — mix (one-stream principle). The old treatment was also a real cost: every track's canvas covers the full runway window, so per-track `blur()` forced huge filtered composited layers, and the per-track glow duplicated the runway rails (`.timeline::before/::after` stay the single set of runway borders). The snap-while-muted rule extends #492's "silent node → snap params, no zipper risk" rationale — without it, releasing the mute (an instant boolean) while the dim was still ramping let a muted loud track pop ~12 dB hot for 100 ms. The re-anchor guard exists because `pointer-events: none` does not make the toolbar's Undo unreachable (keyboard activation still fires it), and a dangling focus id dims the whole mix with no foreground and no cycle buttons. All three caught/shaped by code review before shipping, each with a red-then-green test.
**Source:** #488 follow-up tuning session (owner direction, 2026-07-20); supersedes the phase-1 visual treatment from #490/#508.

## 2026-07-20 — Signal→channel sync re-binds at channel recreation; effect macros map mix params only

**Decision:** `TrackService.recreateChannel` (#492) ends by calling a private `resyncSignals` — dispose any existing sync effects, re-run `setupChannelSync` against the fresh channel — instead of relying on `createSignals` having wired the sync. Separately, `EffectsChain`'s one-knob macros (Space/Echo/Tone) map the mix parameters only (wet, feedback, cutoff); the character parameters (reverb decay, delay time) are fixed named constants.
**Why:** The undo flow (`useTrackSideEffects` in `projectPageEffects.ts`) recreates signals _before_ the channel exists, so `createSignals`' "wire sync only if the channel already exists" guard silently skipped it — every control on an undo-restored track (volume/mute/solo, and the new effect sliders) was dead: UI updated, audio unchanged, no error. Re-binding at recreation is the right altitude because the sync effects run immediately on creation, pushing every current signal value into the fresh channel — which is also what closes the #212 "recreateChannel silently loses a non-persisted param" class for effect amounts ahead of M5's persistence. Found by four independent code-review angles converging; fixed red-then-green. Macros: `Tone.Reverb` regenerates its IR asynchronously on every decay set (silent until `ready`, #489) and delay-time ramps pitch-warp the echoes — neither survives a live slider drag, so the knob maps the mix and the character stays constant. Ear-tuning of the curve constants is deferred to the on-device QA pass (spec 004 open question 2).
**Updated (2026-07-27, `/harness-audit`):** Echo's delay time is no longer a fixed constant — `EffectsChain.setEchoSync()` (spec 007, #560/#582, postdates this entry) makes it tempo-syncable, deriving it from the track's estimated BPM instead of a named constant when sync is on (`kb/decisions.md`, 2026-07-25 entry). Reverb decay stays a fixed constant as described.
**Source:** Issue #492 (spec 004 milestone 4).

## 2026-07-20 — Per-frame ballistics smoothing state resets wherever the idle frame already renders, not on a data-shape check alone

**Decision:** `BarSmoother` (spec 003 milestone 4, #483 — attack/decay smoothing on the playhead meter's semitone bars) gained an explicit `reset()`, wired into `renderLoudnessMeterIdle` rather than only auto-resetting when its target array's length changes.
**Why:** The only reset condition originally implemented — "the incoming array length differs from the stored one" — never actually recurs at runtime: CQT bar count is fixed by `AudioContext.sampleRate` for the component's whole lifetime, so that branch fires once (mount) and never again. Every real discontinuity (pause, stop, seek) instead left the smoother's state untouched, so resuming after a loud passage visibly decayed the stale pre-pause bar heights (~300ms at `DECAY_COEFF=0.15`) instead of reflecting the new position immediately. The fix didn't need a new call site: `renderLoudnessMeterIdle` already fires on every one of those transitions (`useScrubberScroll.ts`'s `!playing` effect and its scroll/seek sync), so resetting there covers all of them for free. General shape: a per-frame stateful smoother's "state looks initialized" check (array length, non-null, etc.) is not the same as "state is still valid for this playback session" — the latter needs an explicit signal tied to the domain's actual discontinuity points. Caught by three independent code-review angles (line-by-line, removed-behavior, altitude) converging on the same bug before it shipped.
**Source:** Issue #483 (spec 003 milestone 4).

## 2026-07-20 — A gesture recognizer's click-suppression ref must not double as another effect's "gesture in progress" gate; a second pointer must not reset an already-locked gesture

**Decision:** `useTrackCycleGesture`'s (#491) `isCyclingRef` — kept true from a completed horizontal cycle gesture until the _next_ pointerdown, specifically to suppress the trailing synthetic click — is read directly by `Scrubber.tsx`'s click handler, not folded into `useScrubberScroll`'s `isUserScrubbing()` (which also gates the geometry-resync `useLayoutEffect`). Separately, `useTrackCycleGesture`'s `handlePointerDown` only resets axis/origin/`isCyclingRef` when `pointerCountRef` reaches exactly 1 (a genuinely new gesture), not on every pointerdown.
**Why:** `isUserScrubbing()`'s consumers include a geometry-resync effect that fires on drawer/resize/orientation changes unrelated to any pointer activity — folding in a ref designed to stay true indefinitely after a gesture ends (bounded only by "the next pointerdown", not by time) silently starved that resync for however long the user went before next touching the runway (e.g. swipe to cycle, then open the mixer via a toolbar button — the timeline never resynced to the new drawer height). Separately, resetting axis/origin/`isCyclingRef` unconditionally on every pointerdown meant an incidental second finger (a palm brush that never becomes a real pinch) discarded an already-locked, still-live single-finger gesture — `useScrubberScroll`'s own `handlePointerDown` avoids this by never touching `scrubStateRef` at all, only `pointerDownPosRef`. Both caught by `/code-review` (four independent finder angles converged on the first; one on the second, later independently confirmed), each fixed with a red-then-green regression test.
**Source:** Issue #491 (spec 004 milestone 3).

## 2026-07-20 — `work-issue` commits feature code, review fixes, and the KB update as three separate commits

**Decision:** `work-issue`'s old combined "Ship" step (commit feature code including any review fixes, then commit the KB update separately) is split into three steps — Commit (feature code, before review runs), Review (`/code-review`, its fixes committed separately), Pay back (`/kb write`, committed separately) — landing three distinct commits per PR instead of two.
**Why:** Committing the feature code only at Ship time meant `/code-review` ran against an uncommitted diff and its fixes were silently folded into the same commit as the original implementation — the PR history couldn't show what review actually changed. Committing before review makes the fix commit a visible, separate diff.
**Source:** `.claude/skills/work-issue/SKILL.md`, `.claude/skills/kb/SKILL.md`.
**Superseded (2026-07-22):** the three-commit shape (feature → review fix → KB) still holds, but "Review, before Ship" no longer does — Ship (open the PR) now comes right after Commit, and Review moves after Ship as a human-gated pause. See the 2026-07-22 entry above.

## 2026-07-20 — A React-state-derived signal module's enter/exit lives in one `useEffect`, not scattered across every setter of that state

> **Partly superseded** (2026-12-26): edit mode's module is gone; the pattern stands.

**Decision:** `editModeSignals`' `activeEditTrackId` (spec 004 milestone 2, #490) is entered/exited from a single `useEffect` in `Workstation.tsx` keyed on `activeSheet`, not from each individual handler that can change `activeSheet` (`toggleMixer`, `toggleLyrics`, `toggleEffects`, `toggleRecording`, the drawer's own close button).
**Why:** an earlier version called `enterEditMode`/`exitEditMode` only from the effects-drawer's own open/close handler. Switching sheets via a _different_ toggle (e.g. clicking "Show mixer" while the effects drawer was open) changed `activeSheet` without going through that handler, leaving `activeEditTrackId` stale — `Timeline` kept rendering every track as `--edit-background` with no drawer open and no active track. The same gap meant the signal was never cleared on unmount either (project navigation remounts `Workstation`, resetting its `useState` but not the module-level signal), leaking a stale, now-nonexistent track ID into the next project. A `useEffect(() => { if (open) enter(); return () => exit(); }, [activeSheet])` fixes both: its cleanup fires on every `activeSheet` transition _and_ on unmount, so no call site needs to remember to call `exitEditMode()` itself. Caught by three independent code-review angles (removed-behavior, altitude, cross-file tracer) converging on the same bug before it shipped.
**Source:** Issue #490 (spec 004 milestone 2).

## 2026-07-20 — Pinch integration: abort an already-armed scrub via a reducer event, not just gate entry; touchcancel joins touchend

**Decision:** `useScrubberScroll.ts`'s `handlePointerMove` checks `isPinchingRef.current` _before_ the `scrubStateRef !== 'idle'`/pointer-count gates, and — if a gesture is already active — dispatches a new `scrubGesture.ts` event (`pinchStarted`, resolves to `idle` from any state) rather than silently returning. This cancels the pending debounced seek and, if the gesture had already paused playback, resumes it. Separately, `useTimelineZoom.ts` now listens for `touchcancel` alongside `touchend`, both resetting `isPinchingRef.current = false`.
**Why:** #474's pointer-count gate (gesture entry requires exactly one active pointer) already covers a pinch whose two touches land together — the only case CDP's `pinchTimeline` e2e helper can simulate, so those tests passed before this issue's wiring even landed. It does _not_ cover a pinch starting **mid-drag**: a resting finger already past the movement threshold (paused, resume armed) before a second finger joins. Gating pinch suppression only on the pointer-count/idle checks — the initial, "belt-and-suspenders" version of this fix — left that armed scrub to ride to its debounced seek, seeking against scroll math a mid-gesture zoom had just changed. Confirmed unreachable-in-practice for the simultaneous-start case (traced pointerDownPosRef nulling) but load-bearing for the mid-drag one — both by independent code-review agents in the same session, then verified by a red-then-green unit test (`Scrubber.test.tsx`) that fails without the reorder. The `touchcancel` gap is the same missing-cancel-event class that caused the original stutter loop (mechanism 1, #472) — before this diff `isPinchingRef` had no observable effect if stuck, so it was latent; wiring it into the scrub controller made a stuck-true value actively harmful (permanently blocks single-finger scrubbing), also caught red-then-green.
**Source:** Issue #476 (spec 002 milestone 4).

## 2026-07-20 — `window.__mawimbi` dev-only e2e verification bridge

**Decision:** `AudioService`'s constructor sets `window.__mawimbi = { spectrogramCache }` when `import.meta.env.DEV`; the shape is declared in `src/global.d.ts`. e2e tests read worker-produced state (e.g. transcribed melody notes) directly through it instead of reverse-engineering a DOM/pixel proxy for a data claim. **Updated (2026-07-27, `/harness-audit`):** the bridge has since grown to the shape in `src/global.d.ts` (`src/global.d.ts`) as later milestones (#484/#538/#543/#554/#567) needed their own direct-read seams — still DEV-only, same rationale, just no longer a single field.
**Why:** Milestone 1 of spec 003 (#480) needed to prove "a known note exists at a known time" after real Basic Pitch transcription. The candidates were screenshot-decoding the piano-roll overlay's paint (fragile: the overlay draws on the same canvas as the already-colorful spectrogram content, under a 3D tilt transform, so isolating "melody-note pixels" from "spectrogram pixels" would require reimplementing the renderer's coordinate math in the test) or a direct read. `kb/verification.md`'s own hierarchy prefers a direct state read for a data claim — the bridge is that, just reachable through `page.evaluate` instead of a plain getter. Scoped minimally (only `spectrogramCache`, not the whole `AudioService`) and DEV-only, so it never exists on deployed builds — e2e always runs against `npm start` per `playwright.config.ts`, so DEV-gating alone (no `?query` escape hatch, unlike `?tune`) is sufficient.
**Source:** Issue #480 (spec 003 milestone 1).

## 2026-07-20 — PlaybackService command epoch bumps only on real transitions, not guarded no-ops

**Decision:** `PlaybackService.commandEpoch` (issue #475: lets the scrub controller cancel an armed auto-resume if an explicit command intervenes during the debounce window) is bumped inside `play()`/`pause()`/`stop()` only on the branch where a real state transition happens, after their early-return guards — not unconditionally at the top of the method. `rewind()`/`seekTo()` have no such guard and keep bumping unconditionally, since every call to them is a real command regardless of prior state.
**Why:** `play()`/`pause()` are also invoked as incidental cleanup by `RecordingService`/`workstationEffects.ts` (count-in cancellation, overdub start/stop) while playback may already be in the target state. `isActivelyRecording()` is false during count-in ('armed' state) — only true once actually 'recording' — so scrubbing isn't gated off during count-in, making it reachable for a scrub's armed resume to overlap with one of these incidental calls. Bumping the epoch on a guarded no-op there would spuriously cancel a resume that had nothing to do with the intervening call. Caught by three independent code-review angles (removed-behavior, cross-file trace, altitude) converging on the same bug before it shipped, in the same session that introduced the epoch.
**Source:** Issue #475.

## 2026-07-20 — Gesture entry requires exactly one active pointer; end-of-timeline compares raw numbers, never toFixed(1) strings

**Decision:** `useScrubberScroll.ts`'s gesture-entry threshold check (issue #474) only fires with exactly one pointer down; a second pointer joining clears the tracked origin. `PlaybackService.isAtEndOfTimeline()` compares `transportTime >= totalTime` directly, never `toFixed(1)` string equality.
**Why:** A two-finger pinch's `touchmove` handler calling `preventDefault()` suppresses the native _scroll_ the browser would otherwise generate, but not the parallel `pointermove` events per finger — each still fires and can cross a movement threshold on its own, so any pointermove-driven gesture check must explicitly gate on pointer count or a pinch misreads as a one-finger drag. Separately, `"10.06".toFixed(1)` → `"10.1"`, never `"10.0"` — a frame that steps over the 0.1s rounding bucket makes string-equality end-of-timeline detection miss the end entirely; the raw numeric `>=` has no such gap. Both found by code review during #474's implementation, before either shipped.
**Source:** Issue #474 (spec 002 milestone 2), PR #498.

## 2026-07-19 — Input-driven gesture model replaces heuristic scroll-source attribution for scrub detection

**Decision:** The scrubber's scrub/gesture detection (spec 002) is a small UI-local state machine (`idle → gestureActive → pendingSeek → idle`) entered **only** from real input events — wheel ticks, `touchmove`/`pointermove` past a movement threshold — never inferred from `scroll` events. `scroll` events only sync visuals and extend the seek debounce while a gesture is active. The two booleans this replaced (`isProgrammaticScrollRef`, the pointer-down override) were deleted, not patched; `PhantomScroller` now handles `pointercancel`/`lostpointercapture` alongside `pointerup`. `PlaybackService` gained a `commandEpoch` counter so explicit transport commands cancel a pending auto-resume armed by a scrub. Two alternatives were rejected: patching the existing flags (add `pointercancel`, add a movement threshold, fix the parity race) and expected-value matching (compare `scroll` events against the value the animation loop last wrote).
**Why:** the flag-patching option converges on the same mechanisms as the state machine anyway, but scattered across five mutable booleans without a by-construction guarantee — the same shape as the losing side of the PhantomScroller decision below, and of #419→#420's heuristic-touch-proxy-loses-to-native-surface pattern. Expected-value matching still infers user intent from `scroll` events and needs epsilon comparisons against clamped/fractional `scrollTop` — the same brittleness class as rect assertions near transforms (`kb/verification.md`). The chosen design uniquely removes the user-vs-loop ambiguity: the animation loop never generates input events, and it's suspended (not writing `scrollTop`) while a gesture is active, so "only the user produces input events during a gesture" holds by construction rather than by bookkeeping. It also fits the state-machine discipline below (unit-testable transitions) instead of adding more heuristics. **Dissent, unresolved:** if real touch momentum has a >200 ms gap between `scroll` events, the seek debounce can fire mid-momentum — the seek commits and playback resumes while leftover momentum events keep arriving; those are correctly ignored for scrub purposes but briefly fight the animation loop's writes visually. No fix shipped speculatively; flagged for the on-device QA checklist (#510) and, if observed, the fix is to extend the gesture window while scroll velocity is nonzero rather than pre-engineering it now.
**Source:** `specs/002-playback-scrub-contract.md` (Design → Council decision record); issues #473 (PR #496), #474 (PR #498), #475 (PR #502), #476 (PR #509).

## 2026-07-19 — Stub Node-only transitive ML dependencies

**Decision:** `package.json` `overrides` maps `onnxruntime-node` and `sharp` to an in-repo empty package.
**Why:** the packages are dead weight (all inference is in-browser), and a _local_ stub — rather than a registry "empty package" — keeps third parties out of the supply chain. Sizes, recovery-speed rationale, and the runtime failure-mode gotcha: CLAUDE.md, "Stubbed Node-only dependencies".
**Source:** PR #466.

## 2026-07-19 — Runway is a pure transform stage; PhantomScroller is the only scroll container

> **Partly superseded** (2026-12-26, #623): the runway transform, rails and tuning overlay are gone. `PhantomScroller` is still the only scroll container.

**Decision:** No scroll container inside the tilted plane; scroll position is applied as a `translateY` offset stage, and spectrogram canvases are positioned imperatively in the draw rAF loop.
**Why:** Scroll clipping happens in pre-transform layout space, so a scrolling tilted plane clipped everything at/above the playhead before the transform could project it into view — while rect-based tests kept passing. Also removes tilt-side `scrollTop` clamping (#450) by construction.
**Source:** Issue #459, PR #464.

## 2026-07-18 — Solve runway geometry in JS, accept one-frame resize lag

**Decision:** Timeline padding and all runway transforms come from `runwayProjection.solveGeometry()` in JS, replacing pure-CSS `cqh`/custom-property mechanisms.
**Why:** The layout→screen mapping is nonlinear under perspective; CSS `calc()` cannot express the inverse projection, and the linear approximation drifted whenever tilt + open drawer combined. Cost: padding lags one frame behind _continuous_ native resize (tracked as #453 — accepted tradeoff, not a regression to revert).
**Source:** Issues #443, #445, #453; PR #452.

## 2026-07-18 — Edge rails instead of fog on the runway

**Decision:** Atmospheric fog gradient removed in favor of glowing rails along the timeline edges, rendered as CSS pseudo-elements so the existing `rotateX` projects them.
**Why:** Fog sat behind the playhead's frequency-bar overlay and read as mud; rails match the Beat Saber-style reference art. Fog is deliberately not coming back (scope note on #446). Fog's _first_ life was PR #397, removed in #410 — #454 was already a second attempt.
**Source:** PRs #454 (fog reintroduced), #456 (replaced by rails).

## 2026-07-18 — Dev-only tuning overlay instead of tune-by-PR

**Decision:** Visual tuning of the runway happens through a live slider overlay (dev builds / `?tune`), which serializes the result as a `runwayConfig.ts` snippet.
**Why:** Six consecutive PRs had shipped just to adjust single parameters; a feedback loop measured in seconds replaces one measured in deploys.
**Source:** Issue #447, PR #455.

## 2026-07-18 — Tap-to-seek rejected; seeking is drag-only

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** Tapping the runway toggles playback; seeking happens only by dragging the flat, untransformed PhantomScroller.
**Why:** Inverse-transform tap seeking (`DOMMatrix.inverse()`) would add screen→plane remapping for a gesture drag already covers. `runwayProjection.screenYToPlane` stays as the general inverse projection, exercised only by round-trip tests — don't delete it as "unused", don't re-propose tap-to-seek.
**Source:** Issue #403 (closed not-planned).

## 2026-03-16 — PhantomScroller: a native scroll surface, not a JS touch proxy

**Decision:** Scrolling is owned by an invisible, untransformed overlay that is a real native scroll container.
**Why:** The 3D tilt shrinks the transformed container's hit-test area to a narrow trapezoid, breaking native touch scrolling. A JS pointer-capture touch proxy (#419) shipped and was replaced one day later: the phantom gets wheel/touch/momentum physics for free and deleted the proxy plus dead-zone wheel forwarding. Precursor of the 2026-07-19 only-scroll-container rule.
**Source:** PRs #419, #420.

## 2026-03-15 — Package-by-feature reorg

**Decision:** `src/` reorganized from package-by-layer (`services/`, `hooks/`, `components/`…) to package-by-feature (207 files moved), layout-only.
**Why:** Understanding one feature required searching several top-level directories; `ls src/features/<x>` now shows everything — navigability for agents as much as humans. Public APIs, signal ownership, and the bridge-hook pattern were deliberately unchanged.
**Source:** PR #415.

## 2026-03-15 — Loudness meter replaces the plasma playhead

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** The playhead visualization is CQT bins as bars in a bordered 2:1 rect; its width is later derived from the solved runway geometry so its edges sit on the rails (#461).
**Why:** The plasma beam (beat detection, spark particles, tendrils) traded simplicity away and its particle internals were untestable (flagged in #365). Deliberate spectacle→simplicity trade.
**Updated (2026-07-27, `/harness-audit`):** the rect is now 3:1 (`METER_ASPECT_RATIO = 3`), per spec 003's bottom-edge alignment/size-reduction milestone (#481) — the 2:1 figure is the pre-spec-003 shape, not current.
**Source:** PRs #417, #418.

## 2026-03-12 — Inverted scroll math, not a CSS mirror flip

> **Superseded** (2026-12-26, #623; see "The runway and the tuning panel are removed"). The code described here is gone; history only.

**Decision:** Time 0 lives at the _bottom_ of the scroll area (`scrollTop = maxScrollTop − time × pps`), with `perspective-origin: center bottom` and `align-items: end` on the timeline grid.
**Why:** The alternative — top-down DOM rendering plus `scaleY(-1)` on the container (#381, eliminating 11 inversion points) — inverts the `rotateX` direction and fought every perspective tuning; #401 reverted it. `align-items: end` fixes the track-placement bug that motivated the flip. Don't reintroduce a mirror flip.
**Source:** PRs #375, #381, #401.

## 2026-03-11 — Runway look from `perspective + rotateX` only; scaleX narrowing rejected

**Decision:** No scale-based narrowing in the runway transform.
**Why:** A `scaleX(0.16)` + 85° tilt build (#395, unmerged) made hit-testing and `getBoundingClientRect` fundamentally unreliable — tests had to be deleted; #397 achieved the look while keeping every test. The same thread documented cross-browser interop problems with `overflow` on perspective containers (CSSWG #8193/#9458): keep overflow on a separate wrapper (foreshadowed the #459 clipping bug).
**Source:** PRs #395, #397.

## 2026-03-09 — Basic Pitch replaces MELODIA for melody extraction

**Decision:** Melody extraction uses Spotify Basic Pitch (TF.js, 22.05 kHz, model self-hosted in `public/basic-pitch-model/`); essentia.js is not used for melody (it does classification and rhythm).
**Why:** essentia's `PredominantPitchMelodia` is monophonic DSP tuned for vocals — chords collapsed to one note, real-world recordings gave mediocre contours. Basic Pitch is polyphonic and instrument-agnostic, and adds pitch-bend data (a path to MIDI export, #182). The swap stayed contained to `MelodyExtractor` because downstream consumes the stable `MelodyNote[]` types.
**Source:** PRs #306 (MELODIA), #354/#355 (replacement).

## 2026-03-08 — Tailwind 4 + shadcn/ui + Vaul replace Ant Design

**Decision:** UI stack is Tailwind CSS 4 + shadcn/ui (owned source) + Vaul bottom sheets; Sonner replaced the message API, Lucide replaced `@ant-design/icons`.
**Why:** Research compared six libraries on mobile-native criteria. AntD lost on enterprise aesthetic, no snap-point bottom sheet, CSS-in-JS runtime cost, and its v5 static `message` API rendering outside the React tree (dark theme never applied to toasts, #247). Mantine was runner-up; MUI rejected (heaviest). Migration ran incrementally with Tailwind coexisting beside AntD via `@layer` until final removal.
**Corrected (2026-07-27, `/harness-audit`):** Vaul is no longer a dependency — `package.json` has no `vaul` entry, and bottom sheets are a hand-rolled `BottomSheet.tsx` + `useBottomSheetDrag` (CLAUDE.md's tech stack list reflects this). The switch away from Vaul happened at some point after this decision with no KB entry recording why or when — flagged here rather than backfilled with a guessed source, since none could be found in this file, CLAUDE.md, or the specs. The rest of the decision (Tailwind 4, shadcn/ui, Sonner, Lucide) still holds.
**Source:** Issue #282, PRs #283 (research), #296–#333.

## 2026-03-07 — Essentia.js + Discogs-EffNet classification, after four failed model swaps

**Decision:** Instrument classification is a purpose-built supervised pipeline: essentia WASM mel spectrogram → Discogs-EffNet embeddings → MTG-Jamendo instrument head (~21 MB total vs 205 MB CLAP).
**Why:** The failures: `Xenova/clap-large` was deleted from HuggingFace hosting and 401'd in production (#244); AST/AudioSet returns broad event labels useless on isolated stems (#249); CLAP zero-shot, loudest-segment CLAP, and music-trained CLAP each labeled _every_ stem "singing vocals" (#250, #261, #266); filename-keyword classification was built and rejected before merge — recordings have no filename and users don't name files by instrument (#259, #261). Lesson: for a narrow classification task, a small supervised head beat every general-purpose/zero-shot model tried.
**Source:** Issue #176; PRs #244–#269.

## 2026-03-06 — Model downloads proxied through same origin

**Decision:** Model URLs use app-relative `/models/*`, proxied by the Vite dev server in development and a Netlify redirect (`/models/* → essentia.upf.edu/models/:splat`) in production.
**Why:** essentia.upf.edu serves no CORS headers, so direct browser `fetch()` fails. Anyone changing model hosting must preserve the indirection.
**Source:** PR #270; `netlify.toml`.

## 2026-03 — IndexedDB: separate stores; storage failures degrade, never wedge

> **Partly superseded** (2026-12-26): a new database, stores listed in `TRACK_DATA_STORES`; `blocked` is to be handled when the version is raised.

**Decision:** `ProjectStorageService` uses separate object stores (`projects`, `audioData`, `spectrograms`; later melodies v2, transcriptions v3) so metadata lists load without pulling audio, with `idb` for async/await and upgrade management (design: issue #237).
**Why (rules from shipped bugs):** a cached _rejected_ `openDB` promise permanently wedged storage for the session — the promise cache must reset on rejection and handle `blocked` (multi-tab; relevant on every `DB_VERSION` bump) (#342). IndexedDB can be wholly unavailable (private browsing) — reads must try/catch/finally into an empty-state render, never a stuck loading state (#311).
**Updated (2026-07-27, `/harness-audit`):** a fourth store, `rhythms` (`DB_VERSION` 4), joined in spec 008 milestone 2 (#568, `kb/decisions.md` 2026-07-25 entry). Per-track stores are now enumerated in one shared `TRACK_DATA_STORES` list (CLAUDE.md) rather than tracked ad hoc per feature — see that entry for why.
**Source:** Issue #237; PRs #241–#246, #311, #342.

## 2026-03-03 — Services own Tone.js; the relay-hook layer was removed

**Decision:** The current architecture — services encapsulate Tone.js, private signals with plain getters plus a `signals` accessor, bridge hooks, workflows coordinate — was fixed in #200–#208.
**Why:** An earlier design had signal-to-signal relay hooks (`useTransportBridge` etc.) translating service signals into engine commands; it was deleted because reactive chains (signal → effect → service → effect) add indirection when the trigger is already a known workflow. Don't reintroduce relay layers as "decoupling". The Q1 migration introduced signals; these PRs defined their ownership discipline.
**Source:** PRs #200, #202–#208.

## 2026-03-03 — AudioWorklet PCM capture for recording; MediaRecorder rejected

**Decision:** `WorkletRecorder` captures raw PCM in an AudioWorklet; `Tone.Recorder` is only the fallback (with a console warning) — both stop-recording branches must stay maintained.
**Why:** MediaRecorder-based paths are structurally unfit for overdubbing: no sample-accurate timing, unpredictable silence trimming, encoding delay; a `MediaStreamDestination` mix loses track separation; `Tone.Offline` can't capture a live mic. Low-latency mic constraints require bypassing `Tone.UserMedia.open()` (see kb/domain.md, Audio engine).
**Source:** PR #123 (research), #209, #210, #219.

## 2026-02-23 — CI runs e2e on PRs only; Netlify deploys itself

**Decision:** No deploy job in GitHub Actions; e2e restricted to `pull_request` events.
**Why:** A deploy-to-Netlify job (#115) was removed the next day (#120): Netlify's own build integration deploys master, and PR-only e2e saves CI minutes. The final state is intentional, not forgotten deployment.
**Source:** PRs #115, #120.

## 2026-02-22 — Undo/redo: command history over project mutations only

**Partly superseded** by the 2026-12-26 entry on edits: `ProjectHistory` replaced `useUndoReducer`, and the way back is computed again at each undo and redo.

**Decision:** `useUndoReducer` records reverse actions computed from _pre-mutation_ state; workstation UI state is deliberately separate so view toggles can never be "undone"; `AudioSourceRepository` buffers are intentionally never disposed in-session, so undo-delete restores a track without re-decoding.
**Why:** The non-disposal especially reads as a leak to a future reader — it is a cache.
**Source:** PR #110.

## 2026-02-22 — React Compiler removed; `useSignals()` is the reactivity mechanism

**Decision:** `babel-plugin-react-compiler` is not wired into the build (the devDep lingers unwired in `package.json` — removal candidate). Every component/hook that reads signals during render calls `useSignals()` — the reason bridge hooks exist in their current form.
**Why:** The compiler's auto-memoization caches signal reads and breaks `@preact/signals-react` v3 reactivity; the library requires either its Babel transform or explicit `useSignals()`. Enabling the compiler reintroduces the #114 failure class: audio engine responds, UI silently frozen.
**Source:** PRs #103 (enabled), #114 (root-caused and removed).

## 2026-02-22 — Signals-based service layer

**Decision:** Service state lives in `@preact/signals-react` signals with single-owner semantics, bridge hooks translating to React, and services as state machines.
**Why:** Decouples the audio engine's state from React render cycles; gives tests synchronous plain-getter access; makes ownership auditable. Seeded by research issue #100, planned as 8 independently-deployable phases (`MIGRATION.md`, PR #102), executed one PR per phase in a day, then regression-cleaned in #114 (lesson: kb/verification.md). Ownership discipline was finalized later in #200–#208 (see above). Full rules: CLAUDE.md ("Design Principles"). (`MIGRATION.md` no longer exists as a standalone file — its content was folded into `FUTURE_PLANS.md` (removed in #626; see git history)'s "Signal-Synced Architecture" section, cited below.)
**Source:** `FUTURE_PLANS.md` ("Signal-Synced Architecture"), issue #100, PRs #102–#111, #114.

## 2026-02-18 — Modernization stack: Vite; npm and Netlify kept

**Decision:** CRA → Vite; npm and Netlify retained.
**Why:** A client-side audio app with no SSR needs → Vite over Next.js/Remix; npm for single-repo simplicity; a static SPA gains nothing from leaving Netlify. The forcing blocker for the whole migration was `react-beautiful-dnd` (unmaintained, React 18-incompatible) → replaced with @dnd-kit.
**Source:** PRs #76 (plan), #77 (execution).
