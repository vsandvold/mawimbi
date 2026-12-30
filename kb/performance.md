# Performance

How established audio programs (DAWs) stay fast, what of it Mawimbi does, and what an agent should ask before it changes something that a big song makes slow. Researched on 2026-12-28 and 2026-12-30 at the owner's request. Read it before you work on speed, or on anything that goes through the clips, notes or tracks of a song.

**What is slow is rarely the sound.** Mawimbi had most of the techniques for sound and drawing, and few of those for editing. That is where it hung (PR #733, `kb/decisions.md`, 2026-12-30).

## Before you change something

1. **How many can there be?** A song has up to 2,000 clips a track, and easily 600 notes. Cost follows the number of pieces, not the length of the song.
2. **How often does it run?** Once for a tap, at every step of a drag, or in every frame.
3. **What does it work out that is already known?** A recording never changes, so what is found in it can be kept.
4. **What does it redo that did not change?** One track was edited, so why look at the others?
5. **What shows that it is fast?** `arrange/__tests__/growth.test.ts` for a function, `e2e/edit-budget.spec.ts` for a panel or a slider, `e2e/string-mode-budget.spec.ts` for playing.

## Editing

| Technique | Who does it | Mawimbi |
| --- | --- | --- |
| Pieces that point into a recording that never changes | DAWs in general. VS Code stores text the same way [1] | Yes: clips |
| Finding a piece without going through all of them | VS Code: a balanced tree [1]. Ardour: keeps where it last looked in an envelope [2] | Yes: sort once, then search (`shared/findOverlaps.ts`). A tree is not needed for 2,000 clips |
| The intention is stored, not its result | Envelopes with few points. Ardour thins out recorded ones [2], Live has Simplify Envelope [3] | Yes for fades: ramps on a setting (`tracks/curves.ts`, spec 015). Volume, pitch and length of a part are still clips |
| Many changes, one message | Ardour holds back its notifications until a group of changes is done [4] | Yes: the commands of one edit are applied together |
| Only what changed is worked out again | General practice | Partly: sound that stays the same plays on untouched (`ClipPlayback.exchange`). What is redone all the same is below |
| Only the newest value counts during a drag | General practice | Partly: the picture skips outdated values (`FlowLineClient`), the edit is worked out at every step |

### What one edit works out again

Measured on 2026-12-30 in a production build, CPU slowed six times, eight tracks of four minutes with 600 notes each. One cut or 55 clips a track made no difference.

| Action | Longest wait | What takes the time |
| --- | --- | --- |
| Open Edit on the mix | 0.9 s | Finding and placing the notes of all tracks, 0.4 s. The rest is React |
| One step of Volume on the mix, by key | 0.2 to 0.4 s | Rendering the panel, several times for each step. Placing all notes again, 0.1 s, although only a volume changed. Whether the part fades, 0.1 s |
| Letting go | under 0.1 s | |

- **Fixed at once:** the notes are found shortly after a project opens (`usePreparedParts`), and the fade is asked for once for each change.
- **Left:** a new volume places all notes again, because `getPart` goes by the list of clips. React renders the panel more than once for each step.
- **Harmless:** the song strip paints all tracks again, 0.2 to 0.3 s in all, but 4 ms in each frame.
- **With 1,000 clips a track,** starting playback takes 0.5 s, because each clip in the next four seconds gets its own nodes.

## Sound

| Technique | Who does it | Mawimbi |
| --- | --- | --- |
| Buses: one effect that many tracks share | Live's return tracks [5], Ardour's aux sends [6] | Yes: Space (`SharedSpace`), 55 % to 9 % of a core with eight tracks. All tracks meet in `MixBus` |
| Groups: several tracks through one fader | Live's group tracks [5] | No. A feature of its own. It saves work only if effects move from the tracks to the group |
| Freezing: a finished track is rendered once | Live [7] | Not yet. After streaming, because each frozen track is another recording in memory |
| Working ahead of the playhead | REAPER computes effects early, on all cores [8] | Clips yes, effects no. The browser works out live sound on one thread, so freezing is the way to use the others |
| Only the next seconds are scheduled | The browser goes through all planned changes of an `AudioParam`, which gets slow outside of Firefox [9] | Yes for clips (`playClips`). Anything with many ramps has to do the same |
| What is not heard costs nothing | General practice | Yes: `AudioChannel.rest`, 21 % to 3 % of a core with eight muted tracks |
| Sound is read from storage, not memory | Live, unless a clip is in RAM mode [7] | Not yet. Planned before takes |
| The sound thread never waits | "If you don't know how long it will take, don't do it" [10] | Yes: heavy work is in workers |
| What plays is replaced by a finished copy, not changed | Ardour [11] | Yes: each edit makes a new list of clips |
| Delay compensation | Logic and most others | Not needed: no effect of a track adds delay. The first one that does needs it, live and in the export |

## Interface

| Technique | Who does it | Mawimbi |
| --- | --- | --- |
| Pictures stored at several sizes | JUCE's waveform keeps a small version of the sound [12] | Yes: levels of detail in `flowRenderer` |
| Drawn in the background, and kept | Ardour's waveforms have threads and a cache [13] | Yes for the ribbons (`flowLines.worker`). The song strip redraws all tracks |
| Only what is on the screen is drawn | General practice | Yes: pages near the playhead |
| The load is shown to the user | Live: a meter, an overload light, an indicator for each track [7] | Partly: late frames, dropouts and slow taps in the log overlay |
| A budget for a response | 200 ms after a tap [14] | Yes: the budget specs. Not met yet for most of them |

## Envelopes and automation, for whoever builds volume over time

- An envelope belongs to a setting, volume being one of them, and is a list of points: time, value, and in Tracktion a bend [15].
- Two kinds that work together: automation sets the value, the envelope of a clip changes it relatively [16]. So the volume of a clip can stay, with a curve on top.
- DAWs differ on whether automation follows a clip that is moved. In Live it does, unless one locks the envelopes [3]. In Logic, that of a track stays and that of a region moves along [17].
- The curve of the whole mix belongs on the bus where all tracks meet, after the effects. Otherwise echo and reverb ring on after a fade.
- **Built for fades** (spec 015): `Curves` holds ramps, by the setting that they change. Another setting that changes over time is another key, with a level of its own in the sound. The traps are in `src/features/tracks/CLAUDE.md`.

## Sources

What closed programs do inside is only known from manuals and articles. Ardour, JUCE and Tracktion are open. All were opened on 2026-12-30.

1. [Text buffer reimplementation, VS Code](https://code.visualstudio.com/blogs/2018/03/23/text-buffer-reimplementation)
2. [Ardour, `ControlList.h`](https://github.com/Ardour/ardour/blob/master/libs/evoral/evoral/ControlList.h)
3. [Live manual: automation](https://www.ableton.com/en/live-manual/12/automation-and-editing-envelopes/)
4. [Ardour, `playlist.cc`](https://github.com/Ardour/ardour/blob/master/libs/ardour/playlist.cc): `freeze`, `thaw`
5. [Live manual: mixing](https://www.ableton.com/en/live-manual/12/mixing/)
6. [Ardour manual: aux sends](https://manual.ardour.org/signal-routing/aux-sends/)
7. [Live manual: audio resources](https://www.ableton.com/en/manual/computer-audio-resources-and-strategies/)
8. [Sound on Sound on REAPER](https://www.soundonsound.com/techniques/running-multiple-plug-ins)
9. [Web Audio performance notes](https://padenot.github.io/web-audio-perf/), by a developer of Firefox's audio
10. [Ross Bencina: time waits for nothing](http://www.rossbencina.com/code/real-time-audio-programming-101-time-waits-for-nothing)
11. [Ardour, `rcu.h`](https://github.com/Ardour/ardour/blob/master/libs/pbd/pbd/rcu.h)
12. [JUCE, `AudioThumbnail`](https://github.com/juce-framework/JUCE/blob/master/modules/juce_audio_utils/gui/juce_AudioThumbnail.h)
13. [Ardour, `wave_view_private.h`](https://github.com/Ardour/ardour/blob/master/libs/waveview/waveview/wave_view_private.h)
14. [Interaction to Next Paint](https://web.dev/articles/inp)
15. [Tracktion Engine, `AutomationCurve`](https://github.com/Tracktion/tracktion_engine/blob/develop/modules/tracktion_engine/model/automation/tracktion_AutomationCurve.h)
16. [Live manual: clip envelopes](https://www.ableton.com/en/live-manual/12/clip-envelopes/)
17. [Logic for iPad: automation](https://support.apple.com/guide/logicpro-ipad/lpip5e86f830/ipados)

Mawimbi's own numbers are from desktop Chromium; no phone has been measured. Their sources are the entries of 2026-12-28 in `kb/decisions.md`.
