# 017: Speak to Mawimbi, and it knows the song

**Status:** Issues filed
**Date:** 2026-12-31
**Issues:** tracking #746; milestones #747, #748, #749, #750, #751, #752, #756, #753 and #659 (hold to talk)

## Summary

Phase 4 of the roadmap. Mawimbi works out a **map of the song**: its bars, key, chords and sections. One sees it on the timeline and puts it right with a sentence or a tap. Edits snap to it, and the agent can use it. One holds a button and says what should happen, instead of typing.

**The phase is done when,** on a phone and by speaking, "repeat the last chorus" does it, a wrong chorus or key is put right with one sentence, and a dragged note lands in the key.

**Prototype:** [Chords and sections](https://claude.ai/artifact/9eTfHK5upNEbzqbtrE148u), with sound: the chord in the corner, the strings in Edit, the panel Song, and speaking (played, since such a page gets no microphone). The ribbons are drawn by the app's own code.

## Decided, and assumed

**Decided by the owner on 2026-12-31,** after trying three ways to show the chords (with the sound, in the corner, as strings): "I prefer in the corner, perhaps combined with as string for detailed editing, eg. when the edit panel is open".

**Proposed to the owner the same day, without an answer yet.** Work goes on with them until the owner says otherwise.

- The panel Lyrics becomes **Song**: sections, their chords, and the words below them.
- Speech becomes text **on the phone**, with the model that finds the lyrics today. If it is too slow on the owner's phones, the question comes back with numbers.

**Added the same day while planning,** seen by the owner and not confirmed: a tempo, key and bars without a recording (decision 8), spoken commands that are not edits (decision 9), listening without holding (part of the trial), and what the agent learns about the sound of each section (decision 6). Each can be left out alone.

## Grounding

**Knowledge base and roadmap**

- `ROADMAP.md`, "What 'musical by default' means" and "4. The song map": the rules this spec carries out.
- `kb/domain.md`, "Harmony": the key was right (its root) in 11 of 12 guitar recordings. Plain chords were right for 70 % of the seconds, 86 % where the harmony is a clear triad, 36 % in funk.
- `kb/domain.md`: without drums, the beat can be half a beat off. The recognised instrument is too often wrong to decide by.
- `kb/product.md`: nothing is announced ahead of the beam. Everything but the agent works without the agent. Audio is analysed on the device.
- `kb/performance.md`: how many, how often, and what is worked out again.

**Specs and issues**

- Spec 010: String mode's look is settled, and hue says which track. So harmony gets no colour.
- Spec 013: open question 3 left the chorus to be found later, and "bars and time signatures" out. Both begin here.
- Spec 014 and 016: zooming selects, holding and dragging changes. No gesture is added.
- #659: hold to talk was decided by the owner on 2026-12-27.

**Code read for this spec**

- `rhythm/findBeats.ts`, `arrange/songBeats.ts`, `arrange/getSongGrid.ts`: beats of one leading track, laid out by its clips. Nothing knows where a bar begins.
- `selection/parts.ts`: a section is 16, 32 or 64 beats, counted from a shift that the user can move by a phrase. `Grid.shift` is where the map comes in.
- `analysis/percepts.ts`: the worker goes through the whole spectrum of each recording once, with 24 bins an octave. The pitch classes can be summed up on the way.
- `project/findingsFile.ts`: what is found is stored with the project and in its file, and found again when `FINDINGS_VERSION` rises.
- `workstation/partChanges.ts`: pitch goes in semitones, 13 px each.
- `agent/describeSong.ts`, `editToolDefinition.ts`, `server/agentInstructions.ts`: the agent is told that a bar is four beats, and to ask where a chorus is.
- `transcription/whisper.ts`: Whisper runs in a worker, finds the language by itself, and always works on a window of 30 s.

**Looked up on 2026-12-31**

| Finding                                                                                                                                                        | Source                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| On iPhones, the browser's speech recognition often stops giving results since iOS 27.0, still so in 27.3 beta 1. The report is open, with no answer from Apple | [WebKit 321436](https://bugs.webkit.org/show_bug.cgi?id=321436)                                                                       |
| Chrome on Android cannot recognise speech on the device (May 2026), so there it goes to a service                                                              | [blink-dev](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I)                                                       |
| Beat This! finds beats and first beats of bars. MIT, for the weights too, though some of its training data is under copyright. The small model is 8.1 MB       | [CPJKU/beat_this](https://github.com/CPJKU/beat_this)                                                                                 |
| Others have turned it into ONNX files, which is what the app's runtime reads. Their accuracy for the small model is not given                                  | [songbird-models](https://huggingface.co/ashudesai/songbird-models), [beat-this-onnx](https://huggingface.co/musetric/beat-this-onnx) |
| SongFormer finds and names sections. Its licence and its size for a phone were not found                                                                       | [SongFormer](https://github.com/aslp-lab/songformer)                                                                                  |

**Not known yet,** and settled by milestone 1: how well bars and sections are found at all, chords in full songs, major against minor. Beat This! was not tried, because the environment refused to install what it needs.

## Goals

**The map**

1. **The app knows the bars, key, chords and sections** of a song with a clear beat and harmony, from all its tracks together. How well is measured, and the limits are set from that (milestone 1).
2. **It shows its doubt.** An unsure chord carries a question mark. Without a clear key or bar, there is none, and it says so.
3. **The map follows every edit:** a repeated chorus has its chords, and a cut intro moves all that follows.
4. **What the user says counts more** than what was found, survives reload, undo and the project file, and moves along with the music.

**Seeing it**

5. **The chord and section of this moment are on the timeline,** and nothing is ahead of the beam.
6. **The song strip shows which part is which,** whenever it is there: while one scrolls, and while Edit, Effects or Song is open.
7. **The panel Song shows all of it,** and a tap on a chord goes there.

**Putting it right**

8. **One sentence or two taps** correct a chord, the name of a section, the key, or where bars begin.
9. **Naming one chorus names them all,** where the same music comes again.

**Using it**

10. **A dragged note or phrase lands in the key.**
11. **Sections begin and end on bars,** and move in whole bars.
12. **The agent understands** "the last chorus", "bar 5", "the second chord of the verse", and asks once where it cannot know.

**Speaking**

13. **Hold, speak, let go.** The music pauses meanwhile, and the request is carried out. What was heard, and what was done, is shown with Undo.
14. **English and Norwegian,** with musical words.
15. **Sound from the microphone stays on the device.**

**Safety**

16. **No action gets slower,** and String mode without the names is pixel by pixel what it was.

**Added while planning**

17. **An empty project can have a tempo, a key and bars,** by saying or tapping them, and a click to play the first take to. The click is never in the export.
18. **The usual commands work by voice and without the agent:** play, stop, play from the chorus, loop this, record, undo.

## Non-goals

- **Changing a note within a recorded chord,** or new parts: phase 6. "Change the second chord to A minor" gets the honest answer that Mawimbi now knows the chord, but cannot change it in a recording yet.
- **In tune, On time, Even out:** phase 5.
- **Rich chords by themselves.** Sevenths, ninths and inversions are not guessed. The user can name them, and they are kept as text beside the plain triad that snapping uses.
- **More than one key or time signature in a song.** The map stores where each begins, so that it can come later. Until then, the best one for the whole song counts, and a passage in another key shows as unsure chords.
- **Scales beyond major and minor.** Where neither fits clearly, there is no key.
- **A wake word,** and an agent that talks back.
- **Drawing the map ahead of the beam** on the picture. The strip and the panel show the whole song, as they and the lyrics do today.
- **New gestures.**

## Design

The council was held inline, with the lenses architect, adversary, simplicity, product, performance and verification. No conflict was left that the code or a measurement in milestone 1 cannot settle.

### 1. What is found belongs to a recording, the map to the song

> **Decision:** Each recording stores, once, how strong the twelve pitch classes are (ten times a second), and where bars could begin. The map is worked out from these, laid out by the clips, all tracks together. It is not stored.
> **Rationale:** A chord is a matter of all tracks. This is how beats and notes already work, so an edit needs no new analysis, and nothing stored can be out of date.
> **Dissent:** _Adversary_: muting a track could then change the chords one sees. So muted tracks count too, and drums do not, by how they sound and not by their label. _Performance_: the map changes with every edit. It is worked out per bar, and only for bars whose clips changed.

- **Size:** ten minutes are 6,000 rows of 12 bytes, 72 KB a track.
- **At most** 450 bars, 900 chords (two in a bar) and 64 sections in ten minutes.
- **New feature directory:** `songmap/`, in the layer of notes, arranging and selection.
- **Older projects** have their tracks analysed again in the background (`FINDINGS_VERSION`).

### 2. How each part is found

|          | Method                                                                                                                                                                       | Where it may fail                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Bars     | Two candidates, compared in milestone 1: from the app's own beats, by where the chord changes and the bass is struck, and the small model of Beat This!. Three or four beats | Free tempo, a beat that is half a beat off, 6/8                                                          |
| Key      | The pitch classes of the whole song against major and minor, tuned to the song's own pitch first                                                                             | Relative keys (G major, E minor) have the same notes. A wrong pick between them does no harm to snapping |
| Chords   | Plain major and minor triads, decided per half bar, with a preference for staying and for the key                                                                            | Funk, jazz, a melody that is louder than the chords                                                      |
| Sections | Bars that sound like earlier bars, in harmony and loudness, in groups of 4 or more                                                                                           | Songs on one loop of chords. There, loudness and which tracks play decide                                |

> **Decision:** Found sections are called "Part 1", "Part 2" and so on. Mawimbi does not call anything a chorus until the user or the lyrics say so.
> **Rationale:** What repeats can be heard. What it is called is a guess, and a wrong name would make "repeat the last chorus" do the wrong thing with great confidence.
> **Dissent:** _Product_: a song full of "Parts" looks less clever than one with names. So the first naming does all: "This is the chorus" names each part with the same music, numbered in order. Where words repeat with the music, the agent may offer it as its one question: "Is the part at 0:38 the chorus?" Letters (part A, part B) were dropped, because A and B are chords too.

> **Decision:** Doubt has two levels, sure and unsure, and the limit is set so that at least nine of ten chords without a question mark are right. If that leaves too few in a kind of music, its chords stay unsure.
> **Rationale:** A percentage would mean nothing to a musician. A question mark invites the answer.
> **Dissent:** _Verification_: the limit depends on the recordings it is set on. It is therefore checked on others.

### 3. Corrections are commands, tied to the recording

> **Decision:** `Project.songMarks` is a list of what the user said: `{ kind, trackId, time, … }`, where the time is that of a recording. The kinds are `chord`, `section` (its beginning, and its name) and `bar` (a first beat, with how many beats a bar has). The key belongs to the whole song (decision 8). One command, `SET_SONG_MARKS`, checked and undone like the others.
> **Rationale:** Tied to the song, a correction would be in the wrong place after the first cut. Tied to a recording, it moves, repeats and goes with its music, as notes and beats do.
> **Dissent:** _Adversary_: which track, and what if it is deleted? It is the one that is heard most around that moment. Deleting a track moves its marks to another one that sounds then, in the same undo step. _Simplicity_: the whole map could be stored once somebody corrects it. Then it would no longer follow better analysis, or edits.

- **A correction counts for the same place in equal parts,** if the same guess stood there. The message says so ("Am, in both parts with this music"), and one undo takes it back.
- **A chord with a mark never has a question mark.**
- **Limit:** 1,000 marks.
- **The project file:** marks do not change how anything sounds, so an older Mawimbi may ignore them. Milestone 3 checks that it does, or raises the version.

### 4. How it looks

> **Decision (the owner):** The chord stands in the corner at the bottom left, at every zoom, with the section and bar below it: "Am", "Chorus 2 · bar 3 of 8". While Edit is open, the tones of that chord are also there as strings: thin lines at their height, left of the beam, with their names.
> **Rationale:** The corner is easy to read while playing along, and leaves String mode's picture alone. In Edit one asks which notes fit, and the strings answer that.
> **Dissent:** _Product_: names that leave with their sound would show the last chords as well. That is given up here, and the panel Song has them.

- **With something selected in Edit,** the chord stays, and what is selected takes the line below it: "Phrase 10 of 24, 3 notes". It is the place where Edit says that today, so the two never compete.
- **The strings reach back only as far as the chord does.** Zoomed out, they are short, and never lie under another chord. The root is stronger than the other tones. For an unsure chord all are fainter.
- **The strings are "perhaps" for the owner.** They are a part of milestone 4 that can be left out alone. In Effects there are none.
- **Drawn as text and lines above the canvas,** so the renderer does not change. Its reference pictures prove goal 16.
- **Colours** are the `--picture` variables, in both themes.
- **While recording,** no chords are shown: the take is not analysed yet.

> **Decision (proposed):** The panel Lyrics becomes Song. On top is the chord and the section at the beam, each with its likeliest alternatives as buttons. Below it are all sections with their chords, and the words that are sung in them. A tap goes there.
> **Rationale:** Musicians know songs as words with chords. One panel means no sixth button, and corrections happen at the beam, like all editing.
> **Dissent:** _Simplicity_: the roadmap postpones controls. But without this panel, nobody without access to the agent could correct anything.

- **"More"** under the chord takes any chord by its name. The key and "a bar begins here" are in the header of the panel.
- **Songs without vocals** show the chords alone. Songs without clear harmony show sections and words alone.

### 5. What snaps, and to what

| Edit                                         | Today          | From now on                                                                           |
| -------------------------------------------- | -------------- | ------------------------------------------------------------------------------------- |
| Pitch of a note or phrase                    | semitones      | steps of the key                                                                      |
| Pitch of a chord in a recording              | semitones      | to the nearest places where all its tones are in the key: C goes to F and G, not to D |
| Pitch of a whole track or section of a track | semitones      | semitones, and it says what the chord becomes                                         |
| Pitch of drums                               | none           | none                                                                                  |
| Place of a note or phrase                    | half beats     | half beats                                                                            |
| Place, copy and paste of a section           | half beats     | bars                                                                                  |
| Where a section begins and ends              | every 16 beats | where the map's sections do, or every 4, 8 or 16 bars if none were found              |

> **Decision:** Each note moves by the steps of the key, and keeps how far it was from its step. A blue note stays blue, vibrato and slides stay as sung, and a note that is not touched is never corrected. While a note is dragged, the strings show the steps of the key too, fainter than the tones of the chord.
> **Rationale:** Rules 1 and 2 of the roadmap. Snapping to tones of the chord alone would make melodies impossible, so the chord is shown and not forced.
> **Dissent:** _Adversary_: a wrong key makes the right note unreachable. So "In key" is a switch under More, beside "On beat", and without a clear key it is off. A chord whose tones are outside of the key wins over the key while it sounds. _Performance_: a phrase in steps of the key needs notes shifted by one semitone and others by two, so more pieces are rendered than today. That is why whole tracks stay as they are. As a setting ("a third above"), they are for phase 5.

### 6. What the agent gets

- **It is told the map** instead of beats alone: key, beats in a bar, and per section its name, bars and chords, with question marks. For a song of 100 bars that is a few hundred tokens more with each request (estimate). The evaluation measures what it costs, because all of it comes out of $10 a month.
- **It can name places as people do:** `bars` (from, to), `section` (name, number) and `chord` (number, within a section) join notes, phrases and beats in `what`.
- **It can correct the map:** `set_chord`, `name_section`, `set_key`, `set_bar_start`, which become `SET_SONG_MARKS`, or for the key the command of `songGrid`.
- **Its rules change:** a bar is as long as the map says. It uses a section with a name without asking. With several unnamed parts, it asks one question, and names the part from the answer. Before an edit that rests on an unsure chord, it says so.
- **Edits land on bars** by the functions of `arrange/`, not by the model's arithmetic.

- **It is told how each track sounds in each section,** in a few words that compare with the rest of the song: louder or softer, brighter or duller, noisier or clearer. They come from the features that the picture is made from (`PerceptualFeatures`), so nothing new is analysed. Only what stands out is told.

### 7. Speaking

> **Decision:** Whisper in the app, in its own worker message beside the lyrics. The model is loaded when the button is held for the first time, with progress shown.
> **Rationale:** The browser's recognition is broken on current iPhones and goes to a service on Android. Whisper is there already for the lyrics, and nothing leaves the phone.
> **Dissent:** _Performance_: it always works on 30 seconds, so a request of two seconds takes as long as one of twenty. Nobody has measured that on a phone. So a trial comes first (milestone 2). The aim is under 3 s from letting go to the text. If it takes more than 5 s, the choices are a smaller model, the phone's graphics chip, or a service, and the owner decides about the last one. _Adversary_: song names and "A minor" are easily misheard. The words are shown, and undo is one tap.

- **The button is the speech bubble in the toolbar.** Hold to speak, tap to open the chat. In the chat, it takes the place of Send while the field is empty. It is not a microphone, because that icon means recording.
- **At a keyboard,** holding Space on the focused button does the same.
- **While it is held:** the music pauses, the strip of the chat shows that it listens. Letting go within 0.35 s counts as a tap. Sliding off the button cancels.
- **Then the request is sent at once,** without asking for confirmation. The answer appears over the timeline with Undo, and the music goes on if it was playing.
- **A stream of its own,** with echo cancellation and noise suppression on, which `MicrophoneService` turns off for music. It is closed on letting go. While a recording is armed or running, the button is off.
- **Musical words** are given to the model as a hint, if the library allows it (part of the trial): the names of tracks and sections, the chords, "echo", "chorus".
- **With an instrument in the hands,** holding is hard. Whether one tap that listens until one stops speaking is good enough is a question for the trial. A wake word stays out.
- **Failures in plain words:** no permission, no microphone, nothing heard, no network for the first download.
- **The notice in the chat** stays true: "Your audio is never sent". The text of what was said is.

### 8. A song that has no recording yet

> **Decision (proposed):** `Project.songGrid` holds what was set by hand before there was music: tempo, beats in a bar, and key. It is in the time of the song, beginning at 0:00, and has a command of its own, checked and undone like the others.
> **Rationale:** `songMarks` need a recording to be tied to, and here there is none.
> **Dissent:** _Architect_: two places can say what the key is. So a key that is set later, with music there, is written to the same field, and `songMarks` has no key. Bars and tempo differ, because in a recording they are where somebody played them.

- **Which counts, if a recording disagrees?** Takes that were recorded to the click follow the grid. A recording that was added and has a clear beat of its own takes over, because edits have to land on what one hears. The app says so, with Undo. Without a clear beat, the grid stays.
- **The click** goes to the output beside `MixBus`, so it is in no track, no meter and no export. It uses the sound of the count-in.
- **What the microphone hears of it** cannot be taken out afterwards. Without headphones the app says so once, and the beam can show the beat in silence, as it does today.

### 9. Commands that are not edits

> **Decision (proposed):** The recognised text is first compared with a short list, in English and Norwegian: play, stop, play from a section, loop this, record, undo. Only what does not match goes to the agent.
> **Rationale:** They are the most frequent, cost nothing, need no sign-in, and are done at once.
> **Dissent:** _Adversary_: a list can match too much, and "play the chorus twice" is an edit. So only a whole sentence matches, never a part of one.

- **They call the same functions as the buttons.** "Record" closes the stream of the speech button first, and then goes through arming and count-in like the button for it.
- **While a take is recorded,** the speech button stays off. It is stopped by touch.
- **Without access to the agent,** any other sentence gets the answer that this needs it.

## Verification design

| Goal | Verification                                                                                                                                                                                         | Level            | Artifact                                                                                    |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------- |
| 1    | Bars, key, chords and sections against what people wrote down, with a limit per material. A version that is made worse on purpose has to fail                                                        | evaluation       | `npm run eval:song`, `evals/song/`                                                          |
| 2    | Of the chords without a question mark, 90 % are right, on recordings that the limit was not set on. Noise, a drum loop and a free solo give no key or no bars                                        | evaluation, unit | same, `songmap/__tests__/findKey.test.ts`                                                   |
| 3, 4 | After repeat, move, remove and a deleted track, each mark is at its music. Then undo, redo and reload                                                                                                | unit, e2e        | `songmap/__tests__/marks.test.ts`, `e2e/song-map.spec.ts`                                   |
| 5, 6 | The chord changes within 50 ms of its beat, while playing and while scrubbing. Strings only in Edit, at the height of the notes they name, and none right of the beam or under an earlier chord      | e2e invariant    | `e2e/song-map.spec.ts`                                                                      |
| 7, 8 | Each correction with taps and with the keyboard alone. At 360 x 640, held sideways, and in both themes                                                                                               | e2e              | same, `e2e/themes.spec.ts`                                                                  |
| 9    | One naming names all equal parts, one undo takes all back                                                                                                                                            | unit             | `marks.test.ts`                                                                             |
| 10   | Every step of a drag, measured in the exported sound, is in the key. A note 30 cents flat stays 30 cents flat. Without a key: semitones                                                              | unit, e2e        | `arrange/__tests__/keySteps.test.ts`, `e2e/lift-to-edit.spec.ts`                            |
| 11   | Edges of sections and places of copies are first beats, also in three                                                                                                                                | unit, e2e        | `parts.test.ts`, `e2e/edit-song.spec.ts`                                                    |
| 12   | About 20 new requests, among them the owner's four examples. The two of later phases have to get an honest "not yet". 90 % overall                                                                   | evaluation       | `npm run eval:agent`                                                                        |
| 13   | With a fake microphone and a stand-in for the model: it pauses, sends, shows, goes on, and closes the microphone. Off while recording                                                                | e2e, `@webkit`   | `e2e/speak.spec.ts`                                                                         |
| 14   | 40 spoken requests per language, by synthetic voices: how many give the intended edit                                                                                                                | evaluation       | `evals/speech/`                                                                             |
| 15   | No request with sound leaves the page while speaking                                                                                                                                                 | e2e              | `e2e/speak.spec.ts`                                                                         |
| 16   | No limit is raised at 450 bars, 900 chords, 64 sections and 1,000 marks. A new function that reads clips is in `growth.test.ts`. The reference pictures do not change                                | budget, pixels   | `e2e/edit-budget.spec.ts`, `e2e/string-mode-budget.spec.ts`, `e2e/string-mode-zoom.spec.ts` |
| 17   | Set, undo, reload. A take recorded to the click lies on the grid. A recording with another beat takes over. The export of a project with the click on is, sample by sample, that without it          | unit, e2e        | `e2e/song-grid.spec.ts`                                                                     |
| 18   | Each command in both languages, and 20 sentences that are close to one and must not match. No request leaves the page                                                                                | unit, e2e        | `parseCommand.test.ts`, `e2e/speak.spec.ts`                                                 |
| Feel | Do the names help or disturb while playing? Is a wrong chord quickly put right? Does speaking work with an instrument in the hands, and does an iPhone sound the same after the microphone was open? | human QA         | an issue with a checklist                                                                   |

**New verification infrastructure:** `evals/song` and `evals/speech`. For songs, recordings with annotations are needed that may be used here. The guitars of `evals/notes` come first. Full songs with written-down bars and sections still have to be found, and their licences checked, before anything is committed. If none can be passed on, they are downloaded, as the bass and drums are today.

## Milestones

1. **Measure:** `evals/song`, on single tracks and on finished mixes, with limits of their own, and with both candidates for bars and the simple methods for the rest. Its results set the limits above, and what the phase can promise. If bars are right in fewer than eight of ten songs, "a bar begins here" moves up and is asked for once per song.
2. **Speech trial:** a hidden page on the live site that shows how long recognition takes and what was heard. The owner tries it on their phones. It depends on nothing else and can run beside 1.
3. **The map:** analysis, storage, marks, the command and the project file. Nothing to see yet.
4. **Seeing it and putting it right:** the corner, the strip, the strings in Edit, the panel Song.
5. **Snapping:** pitch in the key, sections on bars, the steps of the key while dragging.
6. **The agent uses the map:** description, places, corrections, instructions, evaluation.
7. **Hold to talk,** as the trial decided, with the commands that need no agent.
8. **A grid without a recording:** tempo, key and bars set by hand, and the click.
9. **Phone test and close-out,** with `kb/` brought up to date.

4, 5, 6 and 8 need 3, but not each other. 7 needs 2. The phone tests of what is built already (#675, #647) come before 3. Milestones 1 and 2 need not wait for them.

## Open questions

1. **Tuning.** A song that was recorded a quarter tone off needs its own reference pitch, or key and chords are found wrong. Milestone 1 includes one that is detuned on purpose.
2. **Two chords in a bar, or more.** Half bars are assumed. Resolved by the annotated songs.
3. **Does a new version of the analysis move sections that somebody has named?** Marks keep their place, but an equal part may no longer count as equal. To be watched when the analysis first changes.
4. **Do finished songs in one file count as material?** Open with the owner. On a mix, notes are hard to find: in one test with four tracks, the pitch line followed the bass 7 % of the time. Chords and bars may still work, which milestone 1 measures.
