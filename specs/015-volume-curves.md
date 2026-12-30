# 015 — Volume curves, with fades first

**Status:** Delivered
**Date:** 2026-12-30
**Issues:** none, built in one pull request

## Summary

A fade becomes what it is: one gradual change of volume, on a track or on the whole mix, instead of a row of pieces with a volume each. It sounds even, it takes the echo and the reverb with it, it can be switched off exactly, and it adds no clips, however long it is. The buttons Fade in and Fade out stay where they are. What they store is a curve that belongs to a setting, so that echo, tone or panning can change over time later without another format.

## What was built differently

- **Two curves for a track.** The owner decided on 2026-12-30 that the fade of a note, phrase or section comes _before_ the effects of its track, like the attack and release of a note, and that of a whole track after them. So `Curves` is `{ volume?, partVolume? }`, and the mix has only the first. After the effects, a fade of one phrase would also have pulled down the echoes of the phrase before it, and its own echo would have come back at full level afterwards. This replaces goal 2 for parts of a track, and decision 2.
- **A cut does not divide a ramp** (decision 3). A fade that is longer than the part that is removed or repeated gets shorter or longer with the song, and still goes from one end to the other. Divided at a cut, a fade-out that lost its middle would jump, and the button could no longer take it away.
- **A new fade takes the place of one of its kind** that is silent at the same moment, or a second, longer fade-out would change nothing one can hear.
- **After the end of the sound, the level stays where a fade left it,** or the echoes of a song that has faded out would come back.
- **`LevelPlayback` schedules** live and in the export. `LevelCurve` puts it on the transport.

## Grounding

**The owner, 2026-12-30:** expected fades "to be handled with automation of amplitude envelopes", and asked for this spec.

**Knowledge base and specs**

- `kb/performance.md`: envelopes in other DAWs, with sources. An envelope belongs to a setting. Live moves it with the clip that is moved, unless locked. Logic has both kinds.
- `kb/decisions.md`, 2026-12-30, "A fade in steps cuts at half decibels": today about 55 clips a track for a fade over a song, about 1,000 before. It cannot always be switched off exactly.
- Spec 013, non-goals: "Volume changes over time. A fade belongs to the beginning or end of a clip." This spec replaces that line and the row "Fade" of its decision 3.
- Spec 014, decision 6: the effects of the mix sit on one bus.
- The owner, 2026-12-28: projects saved in the browser need not survive a change of format. Project files must still open.

**Code read**

- `arrange/fades.ts` makes the steps. `useSongEditing`, `useTrackArranging` and the agent (`arrangingEdits.ts`) call it. Clip volume and clip fades come before the effects, so an echo rings on after a fade of the mix.
- `MixBus` (live) and `addMixEffects` in `renderMix` (export) are the same bus, built twice.
- A track with Space on a clip has two faders (`tracks/CLAUDE.md`): its channel, and that of `PartSends`.
- `arrangePercepts` works out in the line worker how loud each moment of the picture is (`getFactor`).
- `TrackPlayer` follows start, stop, pause and loop of the transport, and `playClips` starts from any position. Only the next seconds are scheduled.
- `Track` and `ProjectState` have optional fields (`clips`, `mixEffects`), each with a rule in `checkEdit`, a reverse in the reducer, and a version in the project file (`projectFileContent.ts`, now 4).

## Goals

1. **Fade in and Fade out on the mix** change the volume of everything evenly over the selected section, or over the whole song. Echo and reverb fade with it, and nothing is heard after the end of a fade-out at the end of the song.
2. **On a track,** they do the same for the selected note, phrase, section or track. Its own echo fades with it. What it has already sent to the reverb rings out, as when its fader is pulled down.
3. **No clips are made or cut.** The track plays the same clips as before.
4. **A second tap takes the fade away,** and the project is then exactly as before. A fade-in and a fade-out over the same span do not disturb each other.
5. **Playing from the middle of a fade, looping and seeking** give the level that belongs to that moment, without a click.
6. **Heard and exported are the same.**
7. **The picture follows:** the ribbons get thinner as it gets softer, also for a fade of the mix.
8. **Moving:** a fade goes along with what it lies in. If a part is moved, copied, repeated or removed, so is every fade inside it. A fade that is longer than the part stays (see "The question for the owner").
9. **The agent** fades with the same command as today, sees the fades that are there, and can take one away.
10. **Saved, undone, and in the project file.** Files of older versions open and sound as before.
11. **Speed:** with 100 fades in each of eight tracks and in the mix, no action is slower than its limit in `e2e/edit-budget.spec.ts`, and playing costs no more script per frame.

## Non-goals

- **Drawing a curve by hand.** On a phone that is a design question of its own.
- **Curves for echo, tone, panning or pitch.** The format is made for them, and none is built.
- **Getting louder than the fader.** A curve goes from silence to the full level. For more, there is the volume.
- **Groups of tracks with one fader.** Fades do not need them (`kb/performance.md`).
- **Turning old fades into curves.** A fade in steps from an older file keeps its steps and sounds as before. The button does not show it as on.

## Design

### 1. A curve is a list of ramps

> **Decision:** `type Ramp = { id, start, end, from, to }`, in seconds of the song, with levels from 0 to 1. `type Curves = { volume?: Ramp[] }`, as `Track.curves` and `ProjectState.mixCurves`. Outside of all ramps the level is 1. Where ramps overlap, the quieter one counts, as with the fades of a clip today. Between `from` and `to` the level is a straight line in amplitude, as clip fades are.
> **Rationale:** A ramp is what the user asked for, so it can be found again and taken away. The key names the setting, so another setting is another key. A curve drawn by hand would be ramps that follow each other. At most 200 for a setting: a limit against broken files, not one that a user should meet.
> **Dissent:** _Architect_: every DAW stores points, not ramps. With points, two fades that overlap melt into one line, and neither can be switched off exactly, which is a fault of today. If drawing by hand comes, it may want points inside one ramp, which can be added to it. _Simplicity_: `{ kind, start, end }` would do for fades. But a cut through a fade leaves a ramp from 0.4 to 1, which that cannot say.

### 2. Where it is heard

> **Decision:** One level control at the end of the mix, after its Space, live and in the export. One for each track, right after its channel and before it is sent to the reverb, and one after the second fader of `PartSends`. One class, `LevelCurve` in `tracks/`, schedules all of them, live and in the export.
> **Rationale:** After the effects, a fade is a fade. Before them, the echo goes on at full level, which is the fault of today. The clips keep their own volume, and the curve comes on top. Live has the same two layers.
> **Dissent:** _Adversary_: a level control that is written by a schedule and by somebody else gets clicks. So nothing else ever writes to these: volume, mute and solo stay on the channel. After a stop, the level stays where it was until something plays again, or the echo of a song that has faded out would come back. A single note that is played while choosing its pitch (`soundNote`) has to be heard also inside a fade, so it sets the level to 1.

`LevelCurve` schedules only the ramps of the next seconds, with the interval of `playClips`, because browsers go through all planned changes of a parameter. It begins at any position with the level of that moment.

### 3. Editing

> **Decision:** `arrange/curves.ts` has plain functions from ramps to ramps: fade, take away, is it faded, and the same four operations on time that clips have (remove, repeat, copy, move). A ramp that a cut goes through is divided there, with the level that it had at the cut. In whole-song edits, the curves of the tracks and of the mix go along with the clips, in the same edit. `arrange/fades.ts` with its steps goes away.
> **Rationale:** Every edit is a checked command, so an edit of time contains `SET_TRACK_CLIPS`, `SET_TRACK_CURVES` and `SET_MIX_CURVES`, which are one undo step.
> **Dissent:** _Adversary_: every operation on time now has a second thing to move, and one that is forgotten leaves a hole in the sound far from the edit. So the functions of `arrangeSong` take and return clips and curves together, and a test compares, for each operation on random songs, the level at each moment of the recording before and after.

### 4. The picture

> **Decision:** The line worker multiplies the loudness of a track with its curve and that of the mix, where it applies clip volume today.
> **Rationale:** One place, and no work on the main thread. While a fade is not dragged, there is nothing to preview.
> **Dissent:** _Performance_: a fade of the mix changes the lines of all tracks. That is what it does today, and it is once for each tap.

### 5. Project file and agent

- The file gets version 5, and only if there is a curve. Without one, it stays as old as it can be.
- The agent's `fade` keeps its form. On `"song"` it writes to the mix, else to the track. A new `unfade` with the same target takes away what lies inside it. The project that it is shown lists the fades of the mix and of each track, in seconds.
- The evaluation asks for the level at a moment (`evals/agent/arrangement.ts`), not for clip fades, so A10 and A11 keep their meaning. It gets one new request: "take the fade at the end away".

## The question for the owner

**Answered on 2026-12-30: "Yes, fades move with their part".**

**What should happen to a fade when the part that it is on is moved?** Live moves it along, Logic leaves it for its track curves. I recommend that a fade goes along if it lies inside of what is moved, and stays if it is longer. Whoever fades a phrase in and moves that phrase means the phrase, and whoever fades the whole song out does not want one moved phrase to change that.

## Verification design

| Goal | Verification                                                                                                                                                                                                 | Level      | Artifact                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------- |
| 1, 6 | Tones on two tracks with echo, and once with Space, on the mix, faded out over 4 s: the level falls in a straight line (±0.5 dB, down to -30 dB), live and exported alike, and is below -60 dB after the end | e2e        | `e2e/fades.spec.ts` with `measureSound.ts`                                    |
| 2    | The same on one track, with the other unchanged. With Space on a clip, the share of the reverb falls too                                                                                                     | e2e        | same file                                                                     |
| 3, 4 | After fade in, fade out, and each again, the project equals the one before. The clips are the same objects throughout                                                                                        | unit       | `arrange/__tests__/curves.test.ts`                                            |
| 5    | Scheduled from random positions, `LevelCurve` gives the level that a direct calculation does. Playing from the middle of a fade: no step larger than in the exported file                                    | unit, e2e  | `tracks/__tests__/curves.test.ts`, `e2e/fades.spec.ts`                        |
| 7    | The ribbon at three times within a fade is thinner than before it, for a track and for the mix                                                                                                               | e2e        | `pictureAt`, same file                                                        |
| 8    | Each operation on time moves, copies, shortens or keeps the fades as described                                                                                                                               | unit       | `arrange/__tests__/curves.test.ts`                                            |
| 9    | Scripted models reach 100 % and 0 %. Once with Claude before merging (about $0.10 for the requests on fades only). Result: 9 of 9 runs of A10, A11 and F1, for $0.18                                         | evaluation | `npm run eval:agent`                                                          |
| 10   | Undo, redo, reload and project file give the same export. Files of versions 1 to 4 open and sound as before (none of them has a fade in steps, whose clips are played as any others)                         | unit, e2e  | `projectFile.test.ts`, `e2e/fades.spec.ts`, `e2e/project-file.spec.ts`        |
| 11   | 100 ramps in each track and in the mix, on the edited song                                                                                                                                                   | budget     | `growth.test.ts`, `e2e/edit-budget.spec.ts`, `e2e/string-mode-budget.spec.ts` |
| 1, 8 | Does it sound even, and does it move as one expects?                                                                                                                                                         | human QA   | issue                                                                         |

New verification infrastructure: a way to read the level of a sound over time, as a list of dB values (`measureSound.ts` measures one stretch at a time). It is part of milestone 1.

## Milestones

1. **The check and the format:** the level over time in `measureSound.ts`, with a test of today's fade that shows the echo that rings on. `Ramp`, the two commands, their rules and reverses, saving, and version 5 of the file.
2. **Sound:** `LevelCurve`, on the tracks and on the mix, live and in the export.
3. **Editing:** `arrange/curves.ts`, the buttons, and the operations on time. The steps go away.
4. **Picture, agent and budget,** with the evaluation.

Milestones 1 and 2 change nothing that a user can see.

## Open questions

1. **Does a straight line in amplitude sound even over a whole minute?** It is what clip fades do, and what the export has today. Other DAWs also offer curves that are even in decibels. The human QA will tell, and a bend could be added to a ramp.
2. **Should a fade of the mix end the export?** Today the export goes on to the end of the last clip. After a fade-out that ends earlier, that is silence. I would leave it, because the same happens when the last clips are quiet.
