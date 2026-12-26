# 010 — String mode: the welding beam

**Status:** Delivered (M1 to M7, #614). Still open: profiling on a phone (#617) and human QA (#618)
**Date:** 2026-12-25
**Issues:** #616 (pull request #614). Follow-ups: #617, #618, #619 (remove the runway?), #620 to #622 (bugs found on the way). #593 is the throwaway spike for spec 009.

## Summary

String mode is the timeline's view. It takes the runway's place, and there is no control for switching between them (decision 12). It keeps spec 009's ribbon model: one layered ribbon per track, height = pitch, thickness = loudness. This spec settles how it moves and how it looks. The ribbons stay where they are. The playhead stands three quarters across and is a welding beam.

- **Right of it is cold wire,** level with the beam and plain. Nothing is shown ahead.
- **At the beam** the sound strikes the wire. The contact is white-hot, as strong as that track sounds.
- **Left of it is hot ribbon, cooling.** Pulses of what was just heard run out along it. Timbre shows there as one quality of the light.
- **Drums** burst off the left side of the beam, only while they sound.

**Two rules decide conflicts.** For the picture, this spec wins over spec 009, PR #594 and the kb. For interaction, today's timeline wins: everything it can do keeps working here (decision 10).

**It replaces spec 009 completely,** including decision 6, which exists only on the branch `claude/spec-skill-prompt-ue05wm`. What it takes over is stated here, so 009 need not be read:

- No React state per frame. The view registers with `timelineRenderLoop` and is skipped when nothing changed.
- The view lies flat, outside `ScrubberTilt`, in the same drawer-adjusted visible box as the runway (`useScrubberGeometry`'s flat variant). The two are never nested, and only one is mounted.
- Focus, edit mode, mute and drag-target use the timeline's own opacity tiers (`getTimelineTrackClass`).
- Dropped: propagation, envelopes, reflections, ripple waves, note bars, and following the most confident note of a chord. Note bars add marks that slide past.

Interactive prototype, with sound, sliders and stem loading: https://claude.ai/artifact/Ka19zXNhTpyohmx8x3FEW3 (private to the owner). The model modules and 69 unit tests are already in `src/features/stringmode/`, not wired to any UI.

The owner made the main choices by looking at the prototype: Contour, then Beam + Grain, then Open, then the beam, the 75 % playhead, one-sided drums and the plain wire. The details of the beam were left to our judgement. What remains is tuning on a real phone.

### Confirmed by the owner, 2026-12-26

- Current features stay as they are. For the picture, this spec decides.
- Ribbons therefore preview an effect while its slider is dragged, as the tiles do (decision 10).
- Swipe up = next track in edit mode.
- String mode is the view. Switching between it and the runway is not a feature (decision 12).
- The prototype's parameters stay configurable in the app (decision 13).

## Grounding

- `kb/product.md` — the runway is short-term auditory memory "with only the slightest anticipation"; approaching events must never strike a line; one stream, focusable sources; two layers of perception, two renderings; mobile first.
- `kb/domain.md` — CQT layout, 24 bins/octave from C1; analysis times are track-buffer-relative (#484); loudness visuals need perceptual scaling.
- `kb/verification.md` — no live worklet frames here (#542); canvas readback is the primary pixel check (#569–#572).
- PR #594 commit messages, for owner direction: "remove the wobbliness altogether", rest on one centre line, contour to both edges, opacity follows volume, neuron pulses, centred meter with a pitch-aligned mirrored spectrum. The PR has no comments; the discussion is on issue #593, which was **not** readable when this was written. The builder checked this spec against it, and decisions 9 to 11 answer the questions that raised.

## What was wrong, measured

All figures come from the repo's own CQT kernel. "Demo" is a synthesized five-track loop with known notes; the recordings are open-licence stems.

| Finding in #594                              | Evidence                                                                                                                     | Fix here                                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The present is not in focus                  | With its geometry redrawn on the new features, 11.5 % of the light falls in the last 280 ms, at 1.1× the density of the past | One lit contact per ribbon, at `now` = 0.75                                                                    |
| Playhead and "now" disagree                  | The meter was centred (19a3057); audio still enters at the right edge                                                        | One `now`; the beam replaces the meter                                                                         |
| Meter and ribbons use different pitch scales | Meter spans 34 % of the box, ribbons 80 %                                                                                    | One axis: MIDI 24–96, `AXIS_LOW_MIDI`/`AXIS_HIGH_MIDI`                                                         |
| The drawn pitch trails the heard pitch       | Causal follower: up to 365 ms late at a note change; mean error 0.60 semitones                                               | Zero-phase smoothing: 55 ms, which is the singer's own glide; 0.11 semitones                                   |
| The no-melody pitch fallback fails on bass   | `f0Bin` is more than a semitone off in 100 % of loud bass frames                                                             | Harmonic sieve + Viterbi: median error 9 cents, 0 % gross; holds from E1 to A5 with the fundamental 30 dB down |
| Flatness does not detect noise               | Click 0.030, tone 0.025                                                                                                      | Harmonic contrast × pitch steadiness: click 0.00, noise 0.04, tone 1.00                                        |
| Loudness is not loudness                     | RMS over log-magnitude bytes: −12 dB changes it by 37 %; bytes clip at −30 dB                                                | Specific loudness, tapped before bytes: −12 dB halves it                                                       |

The two pitch rows describe the path used when a track has **no** Basic Pitch notes. With notes, the follower's lag remains, and the notes themselves are less reliable than they look (decision 9).

## Perceptual basis

Only claims that change the design. Spec 009's section is background reading.

1. **Two auditory stores.** Cowan (1984; reviewed in Li & Cowan 2015, 2019): a literal store under about 300 ms, then an analysed store lasting several seconds. → The hot part of the ribbon covers about the first store. The left end is 0.75 s old. Anything longer is outside this view.
2. **Contour outlasts detail at short delays.** Dowling & Bartlett (1981): contour dominates at 5 s, not at 31 s. → Texture and light fade first along the ribbon, and its line last. **Inference:** the literature supports contour's dominance; the order of the rest is our design choice.
3. **There is no special three-second present.** White (2017) found integration on many scales. → Do not justify any default with "the 3 s present".
4. **Expectation is uncertain and rhythmic.** Dynamic attending (Jones & Boltz 1989; Large & Jones 1999): attention peaks at expected moments. → An honest hint has to be soft. The owner tried several and dropped them all, so this view shows no anticipation (decision 3).
5. **Loudness.** Specific loudness summed over ERB bands with a compressive exponent (Zwicker 0.23; Moore & Glasberg 0.2 above 500 Hz); short-term smoothing αa = 0.045, αr = 0.02 per ms (Glasberg & Moore 2002), so about 22 and 50 ms. This is a simplification of those models, not an implementation of ISO 532.
6. **Timbre is heard as one fused quality, not as partials.** Listeners describe it along shared dimensions: luminance, texture and mass (Zacharakis, Pastiadis & Reiss 2014, English and Greek). Luminance and texture matched how different sounds were judged to be; mass did not (2015). → Two channels, brilliance and roughness. No channel for mass, and nothing that lets a viewer count partials.
7. **Texture is heard as statistics.** Steady sound is summarized by time averages rather than remembered in detail (McDermott, Schemitsch & Simoncelli 2013). That work is on sound textures such as rain, so applying it to instrument timbre is our extension. → Descriptors are smoothed over about 70 ms, and texture is an even, stationary field.
8. **Harsh is angular, soft is rounded** (Adeli, Rouat & Molotchnikoff 2014). Visual texture contrast went with sound brightness, and coarseness with compactness (Giannakis 2006, as cited there). → Edge frays with roughness, and grain gets finer with brilliance.
9. **Roughness** peaks near 70 Hz modulation and fades by about 300 Hz (Fastl & Zwicker 2007). → `describeTimbre()` weighs upper partials by the fundamental's distance from 70 Hz. An estimate, not an asper model.
10. **Streaming.** Large, fast leaps split into separate streams (van Noorden 1975; Bregman 1990). → The link between distant notes thins to a thread.
11. **High-voice superiority** (Trainor, Marie et al. 2014). → In a chord the top note takes the main ribbon and lower notes are companions at half gain.
12. **Things that move together are seen as one thing** (common fate). → When contours, note edges, grain and drums all slide left at one speed, the eye sees one moving strip. That was the scrolling impression. Texture and drums therefore never travel. Only pulses do, and only on the left.

Items 2, 6–8 were read as abstracts or excerpts, 10 to 12 come from general knowledge. Check the originals before quoting them publicly.

## Decisions

### 1. The ribbons stay; pulses move through them

> **Decision.** Left of the playhead, distance is delay: a place `d` half screens away shows the sound of `d × 0.5 s` ago. The left end is 0.75 s old. That is short enough for a ribbon to come to rest during held notes and read as an object; at 1.7 s it did not. Grain is fixed to the screen and simmers in place. Echoes, faint lines at the last few pitches, fade where they are.
>
> **Evidence.** The share of frame-to-frame change explained by one sideways slide, median over 47 moments of the demo loop:
>
> | Version                   | Left of now | Right of now |
> | ------------------------- | ----------- | ------------ |
> | Previous, scrolling 1.7 s | 78 %        | not measured |
> | **This spec**             | 15 %        | 1 %          |
>
> The previous version was measured on the left half at half resolution; the others over the whole side at full resolution.
>
> **Dissent.** Melodic history leaves the screen in under a second. Accepted: String mode shows the "now". Zooming out doubles the history, and the longer memory the runway gave is not shown (decision 12).

Distance is measured in half screens, not in shares of the left side. Moving the playhead therefore neither stretches nor speeds up the ribbons. Checked against the version the owner approved with the playhead at the middle: moved a quarter screen, 0.15 % of samples differ by more than 6 of 255, and none by more than 15 (texture and drums off).

### 2. Timbre is one quality of the light

> **Decision.** The ribbon keeps Contour's soft body and bright centre line. Two descriptors shape its light. **Brilliance** is brightness measured above the fundamental, so pitch alone does not raise it. **Roughness** is beating among upper partials, plus breath and noise. Three treatments use them, and can be mixed:
>
> | Treatment | Brilliance                                    | Roughness                   |
> | --------- | --------------------------------------------- | --------------------------- |
> | `beam`    | Diffuse glow → light gathered into a hot core | —                           |
> | `surface` | Coarser → finer grain                         | Smooth light → grainy light |
> | `edge`    | Feathered → crisp outline                     | Even → frayed outline       |
>
> **Rationale.** An earlier draft drew partials as superposed waves. The owner rejected it: we do not hear frequency multiples side by side, we hear one homogeneous texture. That is also what the timbre research describes. Drawing strands would show the ear's input rather than its result, the same objection this spec raises against the spectrogram.
>
> **Settled: `beam` + `surface`,** the owner's choice. `edge` stays in the shader at 0. The pair gives each perceived quality its own cue, so the two can be read apart.
>
> **Dissent.** _Beam_ may be confused with loudness, since both add light. Mitigation: loudness alone sets the outer width, and beam never changes it. _Grain_ needs room and fades out on ribbons thinner than about 11 px. _Edge_ changes the silhouette, which could be misread as a change in loudness.

Texture is fixed to the screen and changes in place, about five times a second of _audio_ time, so it stops when playback stops. Grain slides between four fixed sizes, because scaling the coordinates would drag the pattern as timbre changes.

Tried and dropped: **Sheen** (matte to polished) and **Nap** (brushed cloth). At real ribbon size both turned Contour into flat bands, and the nap's fibres read as lines again.

Known limits: detuned layers inside one track (chorus, string sections) sound rough, but the CQT cannot resolve that beating. In a chord, partials cannot be told from other notes, so chords take roughness from noise only.

### 3. The wire is plain

> **Decision.** Right of the playhead the wire is level and moves with the beam. It is dim, thin and slightly blurred. It shows no attack, texture, vibrato, drums or coming notes.
>
> **Rationale.** The owner's choice, after trying several kinds of anticipation. With nothing on the right, the beam is the one place where things begin. It also keeps `kb/product.md` whole, because no approaching event strikes a line, and it looks the same while recording.
>
> **Dissent.** The view gives no hint of what comes next. Accepted: it is what the owner asked for after trying the alternatives.

One lead remains, on purpose, in the line itself: smoothing is zero-phase, so a glide starts a few tens of milliseconds before the note. Out of a rest, the silent line leaves the middle up to 0.35 s (`settle`) before the note sounds. Without it, every entry after a rest would be a jump. The owner approved the look with it.

Tried and dropped: **Arrivals** (each coming note as a pulse running in to the beam, as a dot or a swelling), **Trail** (the far end follows the pitch 0.35 s late), **Lean** (the far end reaches the next pitch 0.35 s early), **Run in** (upcoming bends travel in from the right) and **Fork** (a faint branch to the next pitch; doubles every line).

### 4. The playhead is a welding beam

> **Decision.** At each ribbon's pitch the beam makes a contact: a white-hot pool as tall as the ribbon, and a narrow vertical ray that takes the track's hue further out. The sound powers it:
>
> | Sound     | Beam                                     |
> | --------- | ---------------------------------------- |
> | Loudness  | Strength and reach of the ray            |
> | Attack    | Flare                                    |
> | Roughness | Sputter along the ray, in place          |
> | Drum hit  | Flare at the height of the hit           |
> | Silence   | Only a faint line that says where now is |
>
> **Rationale.** It explains the picture without words: light starts where sound happens. It replaces the pitch-aligned spectrum meter, which showed the same information a second time.
>
> **Dissent.** `kb/product.md` says approaching events must never strike a line. Here nothing approaches. If anything ever moves toward the beam, this turns into a note highway.

White hides hue, so the contact stays a few pixels wide.

### 5. Drums burst left of the beam

Unpitched sound gets no ribbon. It is a grainy burst at the height of its loudness-weighted spectrum, so a kick sits low and a hat high. It is drawn at the present only, from the beam to about 80 px left of it, with no memory and no anticipation. Percussion comes from the instrument label when there is one, otherwise from `isPercussive()`.

**From a track to its layers,** in paint order, as in the prototype the owner approved:

| Track               | Layers                                                                    |
| ------------------- | ------------------------------------------------------------------------- |
| Percussion          | One haze line. No ribbon and no echoes                                    |
| Single line         | One haze line for its breath and noise, three echo lines, then the ribbon |
| Chords (decision 9) | Per voice: three echo lines, then the ribbon. No haze                     |

### 6. Analysis runs before the bytes

`PerceptualAnalyser.push(magnitudes)` is called inside the existing CQT loop, before `magnitudeToByte`. It adds no second CQT. #594's worker re-ran the whole transform because frames are released (#540); tapping the first pass and **persisting the result** avoids that. A three-minute track is about 320 KB.

### 7. Renderer: WebGL2, one draw call

> **Decision.** One instanced WebGL2 draw for everything: drums, echoes, ribbons, their contacts and the beam. Each frame sends uniforms and draws once. Features reach the GPU in 25.6 s pages, three per line, with the next page loaded early. This reverses spec 009 Decision 2.
>
> **Rationale.** (a) 009's deciding argument was that canvas readback needs a 2D context. It does not: `ctx2d.drawImage(glCanvas)` in the same task, then `getImageData`, works, and every figure in this spec was read that way. (b) The picture needs a profile _across_ the ribbon, which one Canvas 2D gradient cannot give. (c) Cost:
>
> | 8 tracks, 390×700, DPR 2             | Script per frame          | Notes                                                  |
> | ------------------------------------ | ------------------------- | ------------------------------------------------------ |
> | WebGL2 (this)                        | < 0.01 ms                 | under 2 screens of overdraw                            |
> | #594 Canvas 2D renderer              | 0.6 ms                    | plain ribbons                                          |
> | This spec's first draft in Canvas 2D | 2.3 ms median, 3.3 ms p95 | 165 fills, before rasterization; grain would cost more |
>
> **Not measured:** GPU time on a real phone. This sandbox has software rendering only. M6 measures it.
>
> **Dissent.** _Simplicity:_ a second rendering stack, with context loss to handle. Accepted; it is one file. WebGL2 support is about 98 % on Android and iOS (web3dsurvey). Without it, the app falls back to the runway; do not write a second renderer for String mode.

**Length does not matter.** Eight ribbons with their echoes, before and after paging:

| Song   | Whole song on the GPU | Paged  | Sent to the GPU per frame, playing |
| ------ | --------------------- | ------ | ---------------------------------- |
| 3 min  | 8.4 MB                | 3.1 MB | 33 KB at most                      |
| 10 min | 25.2 MB               | 3.1 MB | 33 KB at most                      |
| 60 min | 147.8 MB              | 3.1 MB | 33 KB at most                      |

A seek loads the pages around the new place at once, about 1 MB here. The feature lines stay in main memory, about 0.8 MB per line for ten minutes. If that shows up in a profile, build them page by page too.

**Against a scrolled strip.** Three ways to move the picture were compared:

| Approach                                                | Fits this picture                                                                                                                                                | Cost                                                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| CSS transform on a pre-drawn strip, or scroll timelines | No. A transform moves finished pixels. Here the shape changes with distance from the beam: width, light, softness and echoes. Grain must stay put as pulses pass | A strip at 390 px/s is 1.6 GB for 3 minutes at DPR 3, so it needs tiles. Per-frame work is almost nothing |
| Canvas 2D redraw                                        | Partly. No profile across a bending ribbon and no grain at a reasonable cost                                                                                     | 2 to 5 ms of script per frame for 8 tracks, before painting. Independent of length                        |
| WebGL2 redraw (this)                                    | Yes                                                                                                                                                              | Under 0.1 ms of script per frame, under 2 screens of overdraw, independent of length                      |

Scroll-driven animations run off the main thread only while the _user_ scrolls. During playback the audio clock leads, so script would have to set the scroll position every frame anyway. They are also what the owner rejected as a look: a strip sliding past. WebGPU was rejected too: about 82 % support and no need.

**Native scrolling still has a job: input.** Scrubbing uses a real, invisible scroll container, as `PhantomScroller` does for the runway (`kb/decisions.md`, 2026-03-16). It gives momentum, wheel and trackpad for free. The renderer only reads the resulting time.

**Frame budget rules.** Register with `timelineRenderLoop` and skip idle frames. No layout reads, allocation or React state in the frame path. Opaque canvas. Device pixel ratio capped at 2, stepping down when frames run late. If a profile shows the main thread blocking frames, move this canvas to a worker with `OffscreenCanvas`; do not do it before.

### 8. Colour

Hue = track. Lightness = sharpness (perceived brightness of the sound). Chroma = loudness. This closes 009's open question 11: high notes already sound sharper, so pitch still brightens the ribbon without its own claim on the channel. Out-of-gamut colours lose chroma, never lightness. Tracks blend with `screen`, so light adds and cannot overflow.

**The stage is always dark,** in the light theme too, because `screen` needs a dark ground. Only the canvas is exempt: the toolbar, drawers and dialogs around it follow the theme. `kb/product.md` records the exception.

Hue alone is not a safe identity cue. With lightness given to timbre, today's five hues are 0.040 apart in OKLab at worst (green/yellow, deuteranopia), and the best possible five reach only 0.057. Changing the palette does not solve it. Identity must also come from pitch position, from focusing a track (mixer focus and edit mode) and from lanes. A tap on the stage never focuses: it plays and pauses.

### 9. Where the pitch comes from

> **Decision.** A single line follows the sieve, the pitch measured from the audio. Only chords follow the notes. `buildVoiceLines` decides per track, and callers always call it, with an empty list while the transcription is still running.
>
> - **Single line:** `features.pitch`, whatever the transcription says.
> - **Chords:** one line per note, highest first, at most four. Pitch is `midiNote + (bend − 1) / 3`. When one note sounds alone and the sieve is within a semitone of it, the sieve gives the detail.
> - **Chordal** means that at least 20 % of note time is struck together, within 50 ms.
>
> **Rationale.** It is what the owner approved: in the prototype, voice, pluck and bass followed the sieve, and only the keys used notes. The prototype's notes were the written ones, though, so the rules below were tested again with real Basic Pitch output.
>
> **Evidence.** Error against the known pitch of the demo parts, in cents, median / 90th percentile, and the share of frames more than a semitone off:
>
> | Part  | Top `midiNote` (before)  | Top note + bend / 3        | This decision     |
> | ----- | ------------------------ | -------------------------- | ----------------- |
> | Voice | 4 / 40, 5 %              | 33 / 46, 4 %               | **3 / 18, 0.1 %** |
> | Pluck | 0 / 900, 50 %            | 33 / 933, 48 %             | **8 / 40, 0 %**   |
> | Bass  | 0 / 0, 5 %, 28 % missing | 33 / 33, 5 %, 28 % missing | **10 / 20, 0 %**  |
> | Keys  | 500 / 800, 95 %          | 533 / 833, 95 %            | **0 / 0, 0 %**    |
>
> The bass goes missing because Mawimbi transcribes nothing under 55 Hz. The first two columns score the pitch source, the last one the finished ribbon, smoothing included.

Three facts about Basic Pitch's output that the rules handle:

- **Bends are contour bins, three per semitone, and a steady in-tune note reads 1, not 0.** Bin 1 is the most common value in all four demo parts (64 to 100 %) and in all four recordings tried (80 to 95 %). A bend beyond a semitone has jumped to another note's contour and is ignored.
- **It reports overtones as quiet notes.** A note 12, 19, 24, 28, 31, 34 or 36 semitones above another, with less than 0.7 of its confidence, is dropped. Without this, the top voice of a chord is usually an overtone.
- **It splits ringing notes when another starts.** Splits up to 60 ms apart are joined before the test for chords. After that, single-line parts score 0 to 6 % struck together, and everything with chords 35 % or more.

**Limits.** Low notes with few overtones are beyond the CQT: its kernel is capped at 100 ms, so neighbouring semitones below about F#1 (MIDI 30) are not resolved unless there are overtones to go by. With three partials, E1 and F1 are read wrong; with eight, offline analysis holds from E1 up. The thresholds were set on these four parts and four recordings. A part that alternates solo and chords counts as chordal throughout.

The runway's `drawPitchBendLine` reads the same bends as semitones, so it draws them three times too far and a steady note a semitone sharp. That is a bug in the runway, outside this spec. It gets its own issue and pull request.

### 10. The timeline's interactions, turned a quarter

> **Decision.** Everything today's timeline does, String mode does, with the same signals and the same code where possible. Time runs sideways here, so gestures along time and across it change places: what was down becomes left, and what was left becomes up.

| Interaction                                  | Runway, until now                                      | String mode                                                   |
| -------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| Tap                                          | Play or pause; stops count-in or recording             | The same                                                      |
| Space, play, rewind, end of timeline         | Spec 002, C1 to C3 and C7                              | The same                                                      |
| Scrub                                        | Drag down = later. Pauses, seeks after 200 ms, resumes | Drag left = later. The same contract (C5, C6), with momentum  |
| Mouse wheel                                  | Scrolls time                                           | Same direction in time. Sideways trackpad scrolling works too |
| Pinch, Ctrl or Cmd + wheel, zoom buttons     | 50 to 800 px/s; blocked while recording                | The same signal and limits                                    |
| Edit mode: swipe across time                 | Swipe left = next track                                | Swipe up = next track                                         |
| Mixer focus, reorder drag, mute, solo, fader | Opacity tiers                                          | The same tiers; the fader also sets `gain`                    |
| Drawers, resize, rotation, fullscreen        | Geometry solved again, time kept                       | The same                                                      |
| Recording and count-in                       | Locks (C9), see below                                  | The same                                                      |
| Effect preview and commit                    | Tiles preview while dragging, and refresh on commit    | Ribbons do both, from the same renders                        |

**The locks,** exactly as in today's code: scrubbing is locked only while a take is being recorded. Zoom is locked while recording is armed, counting in or running. The transport is locked during count-in and recording.

**Effect preview.** The runway renders the seconds in view and lays the tile over the old one. String mode renders the seconds its ribbons show, which end at the present, and draws those until the change is committed or dropped. Same scheduler, same throttle, same limits.

**What zoom does to the picture.** `pixelsPerSecond` sets two things:

- **Scrub pace:** `scrollLeft = time × pixelsPerSecond`, as on the runway. Zooming in makes scrubbing finer.
- **History in view:** `atZoom(STRING_MODE, pixelsPerSecond / 200)`. At the default zoom the look is exactly the approved one.

The history changes with the square root of the zoom, from 0.25 s to 1 s per half screen. In full proportion, the widest zoom would bring the scrolling timeline back: 61 % slide share, against 35 % with the root and 15 % at the default.

**Not drawn here,** because this spec owns the picture: the piano roll, beat rungs, onset ticks, and the loudness-meter playhead. Their data is still computed and stored, because tempo, effects and a later view use it.

### 11. Reduced motion

> **Decision.** Under `prefers-reduced-motion`, draw with `reducedMotion(STRING_MODE)`: `travel`, `flare`, `pulse`, `ripple` and `simmer` are 0. Ribbons lie level across the screen, move only when the pitch does, and still show loudness, timbre and the beam. Checked in the prototype's renderer: it reads clearly, as level strings lit at the beam. Zoom then changes only the scrub pace.

### 12. String mode takes the runway's place

> **Decision.** The timeline shows String mode, for every project and every user. There is no toggle, menu item or setting for choosing a view.
>
> **Rationale.** The owner's decision: switching views is not a feature.
>
> **Dissent.** `kb/product.md` calls the runway the product's identity and its short-term memory. With it go the spectrogram, the piano roll, the beat marks and several seconds of history. Accepted: for the picture, this spec wins. M6 updates the kb.

The runway's code stays in this pull request, for two uses only:

- **Fallback** when the browser has no WebGL2.
- **`?runway`** in the address, for its own e2e specs and for comparing. Nothing in the app links to it.

Either way only one view is mounted, and the other's chunk is not loaded. Removing the runway for good is a separate issue, to be decided after the owner has used String mode on a phone.

### 13. Every parameter stays adjustable

> **Decision.** All parameters of the prototype are configurable properties in the app. `STRING_MODE` holds the shipped values, in one place. The renderer takes the values with every frame, so none is a constant in the shader or the view.
>
> **Live tuning** reuses the app's existing overlay (dev builds, or `?tune` on a deployed build), which today tunes the runway. In String mode it shows the sliders of `flowKnobs.ts`: the prototype's panel, with the same ranges.

- One signal holds the override, as `tuningSignals.ts` does for the runway. The view draws with `override ?? STRING_MODE`, then `atZoom`, then `reducedMotion` when it applies.
- A change shows on the next frame, also while paused, when the render loop otherwise skips.
- `echoTime` is the only parameter that needs data built again, for the echo lines. Do it in the worker once the slider rests. All others are uniforms.
- The overlay must leave the picture visible on a phone: groups fold, and the panel can be minimised without losing the values. Closing it returns to `STRING_MODE`, as today.
- "Copy" gives a `STRING_MODE` snippet ready to paste into `flowParams.ts`.

Not adjustable: the analysis constants in `perceptualFeatures.ts`, `flowLine.ts` and `voices.ts`. They decide what is measured, not how it looks, and a change would mean analysing every track again.

## Settings

One set, `STRING_MODE` in `flowParams.ts`, with every parameter documented. There are no presets. Decision 13 says how it is tuned. `atZoom` and `reducedMotion` derive from it. The prototype's "One note, eight timbres" is the test to judge timbre by: pitch and measured loudness stay the same, so any visible change is timbre.

## Alternatives considered

| Alternative                                             | Verdict                                                                                                  |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Scrolling past (previous draft)                         | Reads as a timeline; rejected by the owner                                                               |
| Ribbons tied to the centre line at both ends            | Stillest left side (3 % slide), but bends pitch away from its true height. The owner preferred them open |
| Whole ribbon jumps to each pitch, only light travels    | Very still, but loses the contour                                                                        |
| Present sweeps across a fixed ribbon                    | Keeps melodic memory, but the present is never in one place                                              |
| Past mirrored on the right                              | Symmetric, but no anticipation; the owner kept only its left half                                        |
| Arrivals, Trail, Lean, Run in, Fork                     | See decision 3                                                                                           |
| Spectrum meter on the playhead                          | Removed by the owner                                                                                     |
| Travelling wave packets (009 Decision 1)                | Motion the audio did not make; rejected by the owner                                                     |
| Radial wave field (July prototype)                      | Spends width on pan, which `Track` lacks (#168)                                                          |
| Ribbons inside the tilted runway                        | Pitch needs the vertical axis there                                                                      |
| Full spectrum per track (aurora)                        | Shows the mixture before the ear has grouped it (Bregman)                                                |
| One lane per track                                      | Kept as the `lanes` parameter; layered stays default                                                     |
| Partials as superposed waves (first draft of this spec) | Shows components the ear has already fused; rejected by the owner                                        |

## Verification

| Claim                                          | Check                                                                                              | Level           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------- |
| Pitch, loudness, tonalness, noise, percussion  | `perceptualFeatures.test.ts` (done)                                                                | unit            |
| No lag, rests, bridging, brilliance, roughness | `flowLine.test.ts` (done)                                                                          | unit            |
| Echoes, voices, settled look                   | `flowModel.test.ts` (done)                                                                         | unit            |
| Envelopes persist and restore                  | Reload asserts restore ran and extract did not                                                     | e2e             |
| Existing spectrogram bytes unchanged           | Byte equality before and after the tap                                                             | unit            |
| Ribbons do not scroll                          | Slide share on a fixture: left ≤ 25 %, right ≤ 5 %                                                 | e2e readback    |
| Nothing ahead of the beam                      | A click-only track lights nothing more than 20 px right of the beam                                | e2e readback    |
| Timbre reads apart from loudness               | Same note at equal loudness, dull vs brilliant: outer width within 5 %, core contrast differs ≥ 2× | e2e readback    |
| Stopped means still, and not blank             | Two readings 500 ms apart are identical and both show the ribbons; 0 draws between them            | e2e readback    |
| Beam strikes the ribbon                        | A steady tone's contact is within 3 px of its ribbon; silence leaves only the faint line           | e2e readback    |
| Song length does not matter                    | 60-minute synthetic track: feature texture ≤ 5 MB, view not empty at 0:10, 25.7 s, 30:00 and 59:50 | e2e readback    |
| Drag direction                                 | Dragging left raises the time, right lowers it; momentum continues after release                   | e2e             |
| Every interaction in decision 10               | One check per row of its table                                                                     | e2e             |
| String mode is the view                        | A project opens in it with no flag; no control switches views; the runway is not mounted           | e2e             |
| Fallback                                       | Without WebGL2 the runway shows and plays; the runway's own specs pass under `?runway`             | e2e             |
| Every parameter has a slider                   | `flowKnobs.test.ts` (done)                                                                         | unit            |
| Every slider reaches the picture               | Moving it while paused changes the drawn parameters on the next frame; Close restores them         | e2e             |
| Copy gives the settings                        | The copied snippet holds every parameter with its current value                                    | unit            |
| Zoom keeps the time and the look               | Pinch while playing: no pause, no seek. Default zoom equals `STRING_MODE`; slide ≤ 40 % at 50 px/s | e2e readback    |
| 12-TET                                         | 25 semitones from audio to ribbon height: each within 0.25 semitone, spacing varies < 15 % (done)  | unit            |
| 12-TET on screen                               | Contacts of C3 to C5 are evenly spaced within 1 px                                                 | e2e readback    |
| Pitch source                                   | Vibrato kept, overtones dropped, ringing notes not a chord, missed notes drawn (done)              | unit            |
| Reduced motion                                 | A pitch step changes the whole ribbon in the same frame; the grain is identical 1 s apart          | e2e readback    |
| Always dark                                    | The canvas background is the same in both themes; the toolbar is not                               | e2e             |
| Live pitch                                     | Magnitudes pushed one at a time: right pitch (±50 cents) within 100 ms of an onset                 | unit            |
| Live magnitudes match the offline ones         | The worklet's own output, frame by frame, against `analyseCQT` at the same centres                 | unit            |
| Live ribbon matches the finished one           | From 0.2 s back, the rolling window's pitch is within 10 cents of the whole take's                 | unit            |
| Live data reaches the screen                   | Feed frames past the worklet, as `AnalysisProcessor`'s tests do: the contact follows them          | e2e readback    |
| The worklet sends what the ribbons need        | `AnalysisProcessor.process()` posts linear magnitudes, and the same bytes as before                | unit            |
| Context loss recovers                          | `WEBGL_lose_context`, then non-empty readback                                                      | e2e             |
| 60 fps on a mid-range phone at 8 tracks        | On-device profile                                                                                  | profiling issue |
| It reads as pulses in still ribbons            | Owner, on a phone                                                                                  | human QA        |
| Recording from a real microphone               | Owner, on a phone: the ribbon follows the voice, no dropouts, overdub works                        | human QA        |

**WebGL2 in the e2e browser.** `playwright.config.ts` passes `--enable-unsafe-swiftshader`. Playwright 1.63 offers WebGL2 in software without it too, but Chromium has announced the end of that, and every test would then quietly run on the runway fallback. Each String mode check first asserts that String mode is the mounted view.

Readback: create the renderer with `preserveDrawingBuffer: true` when the e2e bridge is on, or a reading taken after the frame is black. Every readback check first asserts that the picture is not empty: at least 200 pixels brighter than 60 of 255. Take that reading while something sounds. One silent ribbon lights 2 such pixels, by design, so a check about silence first proves the view alive at a sounding moment.

Slide share: for luminance frames `a`, `b` 1/30 s apart, with `gx` the mean horizontal gradient and `gt = b − a`, it is `(Σ gx·gt)² / (Σ gx² · Σ gt²)`.

## Performance budget

Test load: 8 tracks (two of them with chords), 390×844 at DPR 2, in String mode. "Measured" is the app itself, in `string-mode-budget.spec.ts` unless noted, with Vite's development build.

**Checked by the agent, in CI**

| What                                         | Limit                                                         | Measured                                         |
| -------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| Script per frame, CPU throttled 4×           | Median ≤ 2 ms, p95 ≤ 4 ms                                     | Median 0.9 ms, p95 1.8 ms                        |
| Draw calls per frame                         | 1                                                             | 1                                                |
| Paused for 2 s                               | 0 draws, 0 uploads                                            | 0 and 0                                          |
| The runway, while String mode is the view    | Not mounted, its chunk not loaded, 0 tile draws               | Not mounted, not loaded, 0                       |
| React commits caused by the view, 10 s play  | 0                                                             | 0                                                |
| Memory growth over 60 s of play, after GC    | ≤ 1 MB                                                        | None (−0.4 MB)                                   |
| Feature texture, 3 and 60 minutes            | The same size, ≤ 5 MB for 32 lines                            | The same, 3.0 MB for 32 lines                    |
| Upload per frame while playing               | ≤ 64 KB                                                       | 32 KB                                            |
| Longest main-thread task from preparing data | ≤ 50 ms for a 10-minute song, throttled 4×                    | 28 to 34 ms                                      |
| Extra analysis time                          | ≤ 10 % on top of the CQT                                      | 4 % (`perceptsCost.test.ts`)                     |
| Added code                                   | Loaded with the project page, ≤ 20 KB gzip without the worker | 18.4 KB (`check-bundle-size.mjs`)                |
| Clock                                        | Drawn time within one frame of the time being heard (M3)      | Within one frame (`string-mode-picture.spec.ts`) |

How to read three of these rows:

- **Preparing data** is every stretch of script in String mode's and the analysis cache's modules while the project loads. The lines are built in a small worker of their own, because the analysis worker can be busy with Basic Pitch for ten seconds. React's development build has longer tasks of its own in that time, and they are not counted.
- **Added code** is String mode's own chunk, tuning panel included. The project page as a whole loads 14.5 KB more than before, because it no longer loads the runway.
- **The texture** takes 5.06 MB for the test load, which has 54 lines and not 32.

CI draws in software, so frame rate and GPU time measured there mean nothing. Do not assert or report them.

**Checked by the owner, on a phone**

| What                                  | Limit                                            |
| ------------------------------------- | ------------------------------------------------ |
| Frames on time over 5 minutes of play | ≥ 95 % at 60 fps, none longer than 50 ms         |
| Sharpness                             | Still DPR 2 after 5 minutes: no step-down needed |
| Sound                                 | No dropouts that `?runway` does not also have    |
| Beam against sound                    | No visible lag on the phone's own speaker        |

To make this readable without tools, show frames on time (%), longest frame, script per frame and current DPR in the existing log overlay while String mode plays.

## Milestones

All done, on the branch `string-mode` (#614). M7 landed before M6's switch, so that recording was never without a picture. #594 was closed when M3 landed.

1. **Tap and features.** Add an optional per-frame magnitude callback to `analyseCQTChunked`; run `PerceptualAnalyser` in `spectrogram.worker.ts`; return features with the analysis result. Checks: byte equality; feature test on `test-tone-10s`, `test-click-120bpm`, `test-chirp-10s`.
2. **Persistence.** `percepts` store, `DB_VERSION` 5, in `TRACK_DATA_STORES`. `restoreOrExtractPercepts()` from **both** branches of `loadOrAnalyse`. Tracks saved before this have no frames, so they need one full CQT, run at idle. An effect commit re-analyses the audio (`effectsRefresh.ts`), so it must replace the percepts as well.
3. **The view.** Until M6 it is reached with `?string`. `StringMode.tsx` registered with `timelineRenderLoop`, outside the tilt. Port from #594: the entry flag, lazy loading, resize dirty flag and opacity tiers. Not its paint order: `screen` light adds up the same in any order. Layers always come from `buildVoiceLines` (decision 9), built in a worker (see Performance budget), and again when the notes arrive. Clock: the time being **heard**, which is `playback.getEngineTime()` minus the context's `lookAhead` and `outputLatency`. The look-ahead counts because `transport.seconds` is the position at `Tone.now()`, and that is 50 ms after `currentTime` in this app; without it the beam would strike 50 ms early. While stopped there is no latency, and the clock is the transport position. Add context loss, a resolution step-down, and the readback helper.
4. **Beam.** Drawn by the renderer already. Hide the old playhead and meter in this view. `BeatPulse` for the brightness of the resting line is left out until the owner asks for it.
5. **Interaction.** Decision 10, complete. Scrub through an invisible native horizontal scroll container (`touch-action: pan-x`), with the scrub controller, zoom hook and cycle gesture shared with the runway and only their axis changed. Track input events, never `scroll` events, to tell the user from the loop. Fader gain → `2^(dB/10)` through `updateLayers`. Reduced motion: decision 11.
6. **In the app.** String mode becomes the timeline's view (decision 12): remove `?string`, add `?runway` and the WebGL2 fallback. Live tuning (decision 13). Give the runway's own e2e specs `?runway`, and move the others to String mode without weakening what they assert. File the issues for on-device profiling, human QA and removing the runway. `/kb write`: update `kb/product.md` where it calls the runway the timeline's view. Mark spec 009 Superseded.
7. **Recording.** The live line is a rolling window of the last 4 s (160 frames). For each analysis frame: push the magnitudes once, pick the pitch, rebuild the window's line, write it into the same array, move `startTime`, then call `updateLayers` and `refresh(layer)`. In a simulated take, the contact sat 0 px (median) from the finished take's. Two gaps to close first: the pitch pick is not causal yet (`finish()` looks at the whole take), and the live worklet posts bytes, which clip at −30 dB. It must post linear magnitudes too, from windows centred half the longest kernel (50 ms) back. The window for the bytes is centred half a hop back, so its long kernels are cut off at the newest sample, and that spoils the pitch of low notes: with three partials, every frame at MIDI 30, 31 and 37 was more than 50 cents off, where the offline analysis was right. The bytes themselves stay as they are. The ribbon trails the sound by those 50 ms while recording. After the take, the normal analysis replaces the live line.

M1 and M3's renderer work can run in parallel; M4 and M5 both need M3.

## Guardrails

- Ribbons, grain and drums never travel sideways. Only pulses move, and only left of the beam.
- Right of the beam is plain wire, level with it. Never announce a coming note: no marks, light, texture or drums ahead. The one exception is the silent line's own glide out of a rest (decision 3).
- The beam is powered by sound. In silence it is a faint line.
- Nothing moves unless audio time moves. No free-running clocks, no `Math.random`.
- Hue is the track. Never pitch, never loudness.
- Timbre is one even quality of the ribbon. Never draw partials, strands or anything countable.
- Loudness alone sets the resting width. Attacks may swell it as they pass.
- `STRING_MODE` and the numbers in `perceptualFeatures.ts` are settled. Adjustable does not mean open: if a check fails, fix the cause or report it; do not tune them to pass.

## Open questions

1. **Is 0.75 s of history enough** on a tablet or desktop, where the left side is wide? One parameter, `travel`.
2. **Should the resting line pulse with the beat?** See M4.
3. **Pan** stays unencoded until #168.

## References

New here; the rest are in spec 009.

- Li & Cowan (2015), Auditory memory — https://memory.psych.missouri.edu/assets/doc/articles/2015/li-d--cowan-n-2015-auditory-memory.pdf
- Dowling & Bartlett (1981), Psychomusicology — https://labs.utdallas.edu/mpac/files/2021/03/1981.pdf
- White (2017), The three-second "subjective present" — https://pubmed.ncbi.nlm.nih.gov/28368147/
- Moore (2014), development and status of the loudness models — https://pmc.ncbi.nlm.nih.gov/articles/PMC4227665
- Glasberg & Moore (2002), J. Audio Eng. Soc. 50 — https://aes2.org/publications/elibrary-page/?id=11081
- Large & Jones (1999), Psychological Review 106
- Zacharakis, Pastiadis & Reiss (2014), Music Perception 31 — https://joshreiss.github.io/documents/2014/Zacharakis%20Pastiadis%20Reiss%20-%20Music%20Perception.pdf
- Zacharakis, Pastiadis & Reiss (2015), Music Perception 32 — https://doi.org/10.1525/MP.2015.32.4.394
- McDermott, Schemitsch & Simoncelli (2013), Nature Neuroscience 16 — https://pmc.ncbi.nlm.nih.gov/articles/PMC4143328
- Adeli, Rouat & Molotchnikoff (2014), Frontiers in Human Neuroscience 8 — https://pmc.ncbi.nlm.nih.gov/articles/PMC4038957
- Fastl & Zwicker (2007), Psychoacoustics, ch. 11 — https://doi.org/10.1007/978-3-540-68888-4_11
- van Noorden (1975), Temporal coherence in the perception of tone sequences
- Trainor, Marie, Bruce & Bidelman (2014), Hearing Research 308
- WebGL2 support — https://web3dsurvey.com/webgl2
