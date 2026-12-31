# 016: One gesture in Edit, and buttons that say what it does

**Status:** Delivered
**Date:** 2026-12-30
**Issues:** none, built in one pull request

## Summary

In Edit, a button chooses what is changed: pitch, place, length, volume, a fade, or a copy of it. Pressing, holding and dragging on the part then changes that one thing, as if the part were a slider. Delete is done with one tap. The second finger, which stretched a held part, goes away.

## What the owner asked for (2026-12-30)

"Simplify the gestures in edit. We keep the press and hold and drag for edit operations. The buttons row in the panel will hold action buttons for pitch shift, time shift/move, time stretch, fade in/out, delete, clone. Drag is the only gesture, we remove pinch. Dragging simply mimics a slider motion over the part itself. [...] It's kind of different edit modes on the press drag gesture."

Later the same evening: "Delete is done with a tap. Clone is done with press hold and drag, making a copy of the part within the same track. It's not the same as a copy/duplicate feature, which would create a new track for the copied part."

Read as follows, not confirmed:

- The pinch that goes away is the one that stretches a held part. Pinching still zooms, which also chooses the part ("Pinch to zoom always works", 2026-12-28).
- Volume was not in the list. It gets a button too, or it could no longer be changed in Edit.

This replaces decision 6 of spec 014 (up and down is pitch, sideways time, a pinch length) and its rule that the first direction counts.

## The buttons

| Button   | Up or right | What it does                                                                                                                             |
| -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Pitch    | higher      | a semitone per 13 px, as today                                                                                                           |
| Move     | later       | half a beat per 24 px, or 20 ms off the beat                                                                                             |
| Stretch  | longer      | 50 to 200 %, in steps of 5 %, as far from the middle either way                                                                          |
| Volume   | louder      | 1 dB per step, -24 to +9 dB                                                                                                              |
| Fade in  | longer      | from none to all of the part, from its beginning, short ones in finer steps                                                              |
| Fade out | longer      | from none to all of the part, from its end                                                                                               |
| Clone    | later       | leaves the part where it is, and puts a copy in the same track where the finger lets go, in the steps of Move. The copy is then selected |
| Delete   | (a tap)     | today's Remove, and Restore on a part that is removed                                                                                    |

- **Up and right are the same, and so are down and left, for every button** (the owner, 2026-12-30: "I think we can allow drag up and right as the same, and down and left, for all actions"). They are the slider's right and left. The direction in which a drag begins, along or across, counts until the finger is lifted, so a slanted drag never works against itself. The pace is the same both ways.
- One mode is always chosen, and shown as pressed. It stays when another part or track is selected, and as long as the project is open. It begins with Volume, the only one that also works on the whole mix.
- The panel has two rows of six: Volume, Pitch, Move, Stretch, Fade in, Fade out; Clone, Copy, Paste, Delete, Alone, More. At 360 px, each is 48 px wide.
- A mode that the part does not have (the pitch of a drum hit, the length of the mix) says why, above the finger.
- A second finger on a held part does nothing.
- Move and Clone reach at least the length of the part either way, so that a copy can go right after it. Copy and Paste go farther. A copy takes the place of what is there, as today; a single note joins it. For a section of the mix, all tracks get the copy and time is put in for it.
- A copy to a new track is another feature, and not part of this.
- Fades get any length, instead of only all of the part. They are the ramps of spec 015.

## Which actions stay

The owner, 2026-12-30: "Feel free to retain other actions like copy, paste/stamp. Think about which actions are truly intuitive and useful, and which may replace others, and what we really need."

| Today                                             | From now on                        | Why                                                                                                         |
| ------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Pitch, Length, Volume, Time                       | stay, as drags                     | the core of editing; Length is called Stretch, Time Move                                                    |
| Fade in, Fade out                                 | stay, as drags                     | and get any length                                                                                          |
| Remove, Restore                                   | stay, as Delete and Restore        | Restore brings back what was deleted long ago, where undo no longer reaches                                 |
| Copy to                                           | becomes Copy and Paste             | everybody knows them, and the step "go there, then confirm or cancel" goes away                             |
| Repeat                                            | goes, Paste does it                | a part rests with its end at the beam, so Paste puts the copy right after it, and each further tap adds one |
| Move to                                           | goes                               | near: Move. Far: Copy, Delete, Paste, which is rare                                                         |
| Copy here, Move here, Cancel, one beat back or on | go                                 | belonged to Copy to and Move to                                                                             |
| Alone                                             | stays                              | one hears best what one changes                                                                             |
| Split, Join                                       | stay under More, for a note        | the only way to correct where notes were found                                                              |
| Section earlier, Section later                    | stay under More, for a section     | the only way to a chorus that does not begin on the grid                                                    |
| Begin here, End here                              | stay under More, for a whole track | to cut the noise before and after a take, at any moment                                                     |
| On beat                                           | stays under More                   | for what was played freely                                                                                  |

- **Paste** puts the copy where the beam is, on the beat if that is on. Right after a part has been copied or pasted, that is where the next one belongs, as Repeat works it out today. What was pasted is then selected.
- What is copied is kept until something else is copied or the project is closed. Paste is off until then. A part of one track can only be pasted in that track, because a clip plays its own recording: on another one, the button says so. A section of the mix is pasted into the mix, and time is put in for it.
- More shows only what applies: at most three buttons, instead of nine of which most were off.

## The question for the owner

**Answered on 2026-12-30: "One slider, for the chosen button".**

**Do the four sliders stay?** Proposed: one slider below the buttons, for the chosen mode, with its value. It is the same movement in finer steps, and the only way for a keyboard or a screen reader (spec 014, goal 9). Four sliders would say everything twice.

## Design

> **Decision:** The gesture machine loses `pitch`, `time` and `length`, and gets one `change`. The timeline reports how far the finger went, up or right if positive. The edit sheet, which knows the mode, turns it into steps.
> **Rationale:** The timeline need not know about modes, so there is no second place that could disagree with the panel.
> **Dissent:** _Product_: today two things can be changed without looking at the panel, and that was "genious" to the owner. Now it takes a tap in between. The owner asked for it, and what a drag does is no longer decided by a slip in the first 9 px.

> **Decision:** Fades become two more kinds in `usePartChanges`, in percent of the part. A preview of the curves joins that of the clips, so that the ribbon gets thinner under the finger.
> **Rationale:** Then they are dragged, interrupted, undone and refused by the same code as the rest.
> **Dissent:** _Performance_: a fade of the mix changes the lines of all tracks at each step. It is measured in `e2e/edit-budget.spec.ts`. If it is too slow, the mix previews nothing.

The part effects stay as they are. The agent and the project file do not change.

## Built differently

- **A finger never needs more than 240 px** from the middle to either end. With many steps, as for a clone of a long section, each is shorter.
- **Paste after a phrase or a section goes right after it.** With a note or everything selected, it goes to the beam. Both follow the rule that a part rests with its end at the beam.
- **Clone is off for a whole track and for the whole mix,** and says why. There is nowhere in reach to put it.
- **Fades are in seconds, not in percent.** One hears seconds, and the value is the same after the part gets another length.
- **Held sideways,** the tiles of all panels are 44 px high instead of 56, and the slider is as wide as the panel, so that two rows and a slider fit into 320 px.

## Verification

| Goal                    | Verification                                                                                                                                                                              | Artifact                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| One gesture             | Every row of the table by touch, measured in the exported sound, one undo step each. An interrupted drag changes nothing                                                                  | `e2e/lift-to-edit.spec.ts`                        |
| No pinch on a held part | A second finger changes neither the length nor the zoom, and a pinch without a hold still zooms                                                                                           | same, and `timelineGesture.test.ts`               |
| Copy and Paste          | Three taps on Paste sound as three times Repeat did, for a note, a phrase and a section, in a track and in the mix. Pasted 30 s later, it sounds as Copy to did. Refused on another track | `e2e/edit-notes.spec.ts`, `e2e/edit-song.spec.ts` |
| Modes                   | The mode stays from part to part and track to track. A refused one says why                                                                                                               | same                                              |
| Fades of any length     | Dragged to half of the part: the level is that of a ramp of half the length. Back to none: the project is as it was                                                                       | `e2e/fades.spec.ts`, `curves.test.ts`             |
| Without a finger        | Everything by buttons and arrow keys                                                                                                                                                      | `e2e/edit-notes.spec.ts`, `e2e/edit-song.spec.ts` |
| Speed                   | No limit is raised                                                                                                                                                                        | `e2e/edit-budget.spec.ts`                         |
| Looks                   | Contrast in both themes, 44 px for a finger, at 360 x 640 and held sideways                                                                                                               | `e2e/themes.spec.ts`, screenshots                 |
| Feel                    | On a phone: is a longer fade-out to the right what one expects, and is stretching right at this pace                                                                                      | human QA                                          |
