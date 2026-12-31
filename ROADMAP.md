# Roadmap

Mawimbi is an intuitive tool for creating music. **You say or touch what you want to hear, and the result is musical by default** (owner, 2026-12-31): on the beat, in the key, within the harmony, and as it is perceived. You ask for a result ("in tune", "a jungle beat", "make this chord minor"), and the app works out the settings.

Speaking to the agent is the main way to ask. String mode shows what happened. Touch is for pointing, listening and adjusting.

This page holds the direction and the order of phases, nothing else. Plans are specs in `specs/`, work and its status are GitHub issues, reasons are in `kb/`. A phase gets its spec before any code. The roadmap is reviewed at the end of each phase.

## What "musical by default" means

These rules hold for every edit, by hand and by asking.

1. **Edits land where the music is.** Time goes to the song's own beats and bars, pitch to its key and to the chord that sounds, and cuts to notes and phrases. Leaving the grid is possible, but has to be asked for.
2. **Snapping never flattens a performance.** The grid is the beat as it was played, not a machine's. Slides, vibrato, swing and blue notes are left alone unless the edit is about them. What was changed by hand is not corrected afterwards.
3. **When the app is unsure, it does not pretend.** Without a clear key or beat it snaps to less, and says so. The agent asks one question instead of guessing.
4. **Harmony belongs to the song, not to a track.** If a chord changes, the bass and the melody that clash with it are part of the edit.
5. **The intention is stored, not its result:** "80 % on time" is one setting that can be turned down later, not hundreds of changed clips. This is also what keeps edits fast (`kb/performance.md`).
6. **Plain words are enough.** "Sadder" and "more drive" have to work as well as "A minor" and "160 BPM".
7. **Every result can be heard, seen and undone in one step,** and has at most one slider: more or less of it.

## Phases

| Phase | What it adds | Done when |
| --- | --- | --- |
| 1. Foundation (built) | One checked set of edit commands, undo, pitch shift, export (spec 011) | #646 and #647 are answered on a phone |
| 2. Agent for the mix (built) | The chat, its server and test requests, the project file (spec 012) | #656 is answered on a phone |
| 3. Editing by note, and arranging (built) | Notes, phrases and sections, by touch and by asking; fades (specs 013 to 016) | #675 and #705 are answered on a phone |
| **4. Speak, and the app knows the song** (next) | Hold to talk (#659). A map of the song: bars, key, chords, and sections with names. It can be corrected by saying so. Edits snap to it, and the agent can use it. A project without a recording has a tempo and a key too, and a click to play to. Playing, looping, recording and undoing by voice. The agent knows how the tracks sound | On a phone, by speaking: "repeat the last chorus" does it, a wrong chorus or key is put right with one sentence, and a dragged note lands in the key. "Play from the chorus" and "undo that" work, and a first take can be recorded to a click in an empty project |
| 5. Musical results from recordings | One request or one slider for a part or a track: Even out, On time, In tune, vibrato, connected notes, natural voices. Making a track clearer in the mix | "Add vibrato to the last note of every vocal phrase" works and sounds sung; On time at half strength still sounds played |
| 6. New parts | Tracks that Mawimbi plays itself: beats, bass, chords. They follow the map, and each of their notes can be changed. One can ask for another version and compare. A recorded part can be played again by such a track | "Add a jungle beat to this arrangement" fits the song and can be varied by asking; "change the second chord from A major to A minor" is right in all tracks that Mawimbi plays, and has an honest answer for those that were recorded |
| 7. Takes, files and long songs | Several takes and punch-in on clips (#174, #175), an audio library, another tempo for a track or the song (#562), sound read from storage in pieces | A part is recorded again without losing the first take, and one recording is used in two projects at two tempos |
| 8. Reach, chosen later | Installable web app (#184), MIDI keyboards and files (#182), accounts and cloud storage, panning (#168) | Set when the phase is chosen |

Specs, issues and `kb/` from before 2026-12-31 count differently: their phase 4 is now 7, and their phase 5 is 8. The drum machine moved from there to phase 6.

**Why this order.** The tools for cutting, moving, shifting and fading exist. What is missing is knowledge of the song: today the app knows beats, notes and phrases, but no bars, keys, chords or choruses. All later phases depend on it, so it comes first, together with the voice that makes it useful. Phase 5 comes before 6 because it builds on sound that is already there. The two depend on the map but not on each other, so they can change places.

**The natural voice does not wait.** Keeping the character of a voice when its pitch changes is a small fix, and is being built ahead of phase 4.

## The owner's examples, and what each one needs

| Request | There today | Missing | Phase |
| --- | --- | --- | --- |
| Repeat the last chorus | Repeating a part of the whole song, by touch and by asking | Knowing where the choruses are, and which bar they begin on | 4 |
| Add vibrato to the last note of every vocal phrase | Phrases, and pitch per note in whole semitones | Pitch that moves within a note; addressing notes by a rule ("the last of every phrase") instead of by number; better notes in voices, where about a third are wrong | 5 |
| Add a jungle beat to this arrangement | Beats of the song | Bars; a track made of notes instead of a recording; drum sounds that may be used freely; a way to write a pattern that fits | 6 |
| Change the second chord from A major to A minor | A chord can be selected, shifted, removed and repeated | Knowing chords; changing one note of a chord, which is exact for parts that Mawimbi plays and not possible in a recording (see below) | 4 and 6 |

They become test requests for the agent, like the 83 it has. A request that belongs to a later phase has to get an honest "not yet" until then.

## What each phase has to settle first

**4. The song map**

- **Measure before building,** as with notes (`npm run eval:notes`): bars, key, chords and sections on recordings that people have annotated. Known so far: key and plain chords look usable, richer chords do not (`kb/domain.md`, "Harmony").
- **Names from the user count more than guesses.** "This is the chorus" is the cheapest way to a map that is right. Repetition, harmony and lyrics then find the other choruses.
- **What cannot be seen cannot be corrected, or asked for.** Nobody says "the second chord" without knowing which that is. The spec needs a prototype of how String mode shows the chord and section being heard, and nothing ahead of the beam.
- **One map per song,** worked out from all tracks, in time of the recordings, and laid out by the clips as beats are today. Corrections are stored in the project.
- **Not all music fits:** three beats in a bar, free tempo, tunings beside 440 Hz, and scales other than major and minor. The app has to notice that and snap to less.
- **How speech becomes text** (#659), on real phones, in English and Norwegian, with musical words.
- **Starting from nothing.** Beats come from a recording today, so an empty project has none. The tempo, key and bars of a project can be set by saying or tapping them, and hold until a recording says otherwise. To settle: which of the two counts when they disagree, and how a click is heard without getting into the take.
- **What one says that is not an edit.** "Play from the chorus", "loop this", "record" and "undo that" are commands of the app, not changes of the project. The usual ones should work without the agent, and so without an invitation. Recording still goes by arm, position, play (`kb/product.md`).
- **Hands on an instrument.** Holding a button is hard while playing. A wake word stays out. Whether a tap that listens until one stops speaking is enough, is judged on a phone.
- **The agent gets what the picture knows:** how loud, bright and noisy each track is, and in which section, in a few words per track. Today it gets the notes of the selection and of the track in focus, without their loudness.

**5. Musical results**

- **A wrong note becomes audible.** Today a drag is relative, so a wrongly found pitch spoils only the picture. "In tune" pulls towards a target, so voices need better notes first. Even out and On time do not, and come first.
- **The agent cannot hear.** After an edit, the app should measure whether the result is what was asked for, before the agent says it is.
- **Vibrato needs no new sound engine.** The pitch library follows a pitch that moves within a note (tried on a test tone, `kb/domain.md`). What is missing is a way to store it, to ask for it, and to find the notes it is for. Phrases have never been measured.
- **"Make the vocal clearer".** Psychoacoustics has to reach the mix, not only the picture. First, measure where one track masks another, by the loudness model that is there. Then give it one control that makes room, instead of an equaliser and a compressor to set. Panning would help too, but waits for its place in the picture.

**6. New parts**

- **What a played track is.** Working assumption: its notes are the source, and it is rendered to sound, so that mixing, effects, picture and export treat it like any other track.
- **Who writes the notes.** Working assumption: the agent, as notes that the app checks against the map, rather than a service that generates finished audio. Those could not be edited note by note, and would need a server, a budget and a look at rights. Whether the beats are good enough is judged by ear, in a trial, before the rest is built.
- **Where the sounds come from.** Only samples that may be passed on. Jungle is known for sampled breaks, which are not free, so its beat is built from single hits.
- **More than one right answer.** A beat can be right in many ways. "Another one" gives a new version, the versions can be compared in the mix, and choosing one is one step to undo.
- **Does it sound good?** The test requests check that the right edit was made, not that it is musical. Before this phase is built, there is a small set of songs and requests whose results the owner judges by ear, and it is repeated when the way of writing parts changes.
- **Loud enough, not too loud.** Every new part makes the mix louder. The export is turned down where it would clip, but what is heard live is not, so the two can differ.
- **Chords in a recording.** Changing one note inside a recorded chord is Melodyne's best-known feature and its hardest, and a patent on it is listed as active until June 2029. So the app offers what it can do well: take the same chord from elsewhere in the recording, or play the part again on an instrument of its own.
- **Your own voice as an instrument.** Humming a melody or beatboxing a rhythm gives notes, which is what a played track needs. It fits the vision and uses note finding that exists. To be tried once played tracks work.

## Postponed, and dropped

- **Postponed: more gestures and controls.** What Edit and Effects have stays, and gets fixed where the phone tests show faults. New abilities come to the agent first, and get a button or slider only if they are used often.
- **Postponed: punch-in, takes and the audio library,** from next to phase 7, and panning to phase 8.
- **Replaced:** the Euclidean drum machine with its step sequencer (#188) and generating with Magenta.js (#177), by the played tracks of phase 6. The piano roll in #182 is dropped, since String mode is the only view.
- **Not planned:** a detection mode, and sliders for vibrato, drift and formants, as Melodyne has them for professionals.
- **Before phase 4 is built:** the phone tests of phases 1 to 3, first #675 (notes and arranging) and #647 (speed). All numbers on speed are from a computer, and phase 4 adds speech recognition on the phone. The specs and measurements of phase 4 do not wait.
- **Goes on beside the phases:** speed. Edits that the agent makes on "every phrase" are larger than those made by hand.

## Open for the owner

Work goes on with the assumption until the owner says otherwise.

| Question | Assumption |
| --- | --- |
| Should finished songs, uploaded as one file, be edited like separate tracks? The plan assumes one instrument per track, so in such a song there is no voice whose phrases could be found | Separate tracks first, and a trial of splitting a song on a phone. The best-known model is a download of 90 to 170 MB, and the licence of its weights is [disputed](https://huggingface.co/adefossez/HTDemucs/discussions/1) |
| Who may use the agent? It is for invited people, within $10 a month, and now becomes the main way to work | It stays so. Snapping, the map and the sliders work without it, for everybody. To be decided before phase 6, when requests get larger |
| May speech go to a service, such as the one of the browser? | Only if recognition on the phone is too slow or too poor, and then with a notice (#659) |
| Is the licence of the analysis library acceptable in the long run? essentia.js is AGPL, and its instrument models may not be used commercially | Yes for an open project. New analysis prefers models that are free to use, such as [Beat This!](https://github.com/CPJKU/beat_this) (MIT) for bars |

## Working assumptions

These hold until the owner decides otherwise.

- **Scope of the DAW:** everything needed to record, arrange, mix and export a song. Ease wins over professional depth (`kb/product.md`), so plug-ins and notation stay out. The note is the unit of editing inside a recording (owner, 2026-12-27; this replaces "tracks are handled as a whole"). In a recording, notes within a chord, and hits that sound together, are one unit until separation is good enough. In a track that Mawimbi plays, each is a note of its own.
- **Editing happens at the beam.** The owner compared three prototypes on 2026-12-27 and chose String mode as it is, with the whole song as a strip on top, over the earlier idea of the focused track expanded below.
- **Zooming selects, holding and dragging changes** (specs 014 and 016), with gestures that belong to an open drawer. Where a request says "this" or "here", that selection is meant.
- **Panning needs a place in the picture.** String mode has none for stereo position, so its spec settles that before the control is built.
- **Punch-in waits for clips.** #525 and #526 record over the original audio. With clips, punch-in is a new clip on top and the old take stays.
- **The agent has one small server.** Calling Claude from the live site needs a place to hold the key: a Netlify function behind a sign-in for invited people (OAuth), limited to $10 a month (owner, 2026-12-27; spec 012). Any further server part needs its own approval.
- **Storage is local, plus project files.** The project file comes in phase 2 (owner, 2026-12-26), because Safari may delete projects that are not visited. Accounts and cloud storage are phase 8 at the earliest.

## Earlier plans

`FUTURE_PLANS.md` (February 2026) is replaced by this page. Its remaining ideas are the open issues labeled `future-plan`. Specs and `kb/` still cite it as a source; read it with `git show ed95e4e:FUTURE_PLANS.md`.
