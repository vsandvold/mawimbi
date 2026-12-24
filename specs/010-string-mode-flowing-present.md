# 010 — String mode: the welding beam

**Status:** Draft
**Date:** 2026-12-25
**Issues:** (filled by /spec-to-issues)

## Summary

String mode keeps spec 009's ribbon model: one layered ribbon per track, height = pitch, thickness = loudness. This spec settles how it moves and how it looks. The ribbons stay where they are. The playhead stands three quarters across and is a welding beam.

- **Right of it is cold wire,** level with the beam and plain. Nothing is shown ahead.
- **At the beam** the sound strikes the wire. The contact is white-hot, as strong as that track sounds.
- **Left of it is hot ribbon, cooling.** Pulses of what was just heard run out along it. Timbre shows there as one quality of the light.
- **Drums** burst off the left side of the beam, only while they sound.

It replaces spec 009's decisions 1 (propagation), 2 (renderer) and 3 (envelopes), and the pitch-aligned meter of PR #594. It keeps decisions 4 (no per-frame React state), 5 (outside the tilt, edit-mode semantics) and 6 (melody notes as the pitch source).

Interactive prototype, with sound, sliders and stem loading: https://claude.ai/artifact/Ka19zXNhTpyohmx8x3FEW3 (private to the owner). The model modules and 28 unit tests are already in `src/features/stringmode/`, not wired to any UI.

The owner made the main choices by looking at the prototype: Contour, then Beam + Grain, then Open, then the beam, the 75 % playhead, one-sided drums and the plain wire. The details of the beam were left to our judgement. What remains is tuning on a real phone.

## Grounding

- `kb/product.md` — the runway is short-term auditory memory "with only the slightest anticipation"; approaching events must never strike a line; one stream, focusable sources; two layers of perception, two renderings; mobile first.
- `kb/domain.md` — CQT layout, 24 bins/octave from C1; analysis times are track-buffer-relative (#484); loudness visuals need perceptual scaling.
- `kb/verification.md` — no live worklet frames here (#542); canvas readback is the primary pixel check (#569–#572).
- PR #594 commit messages, for owner direction: "remove the wobbliness altogether", rest on one centre line, contour to both edges, opacity follows volume, neuron pulses, centred meter with a pitch-aligned mirrored spectrum. The PR's comment thread was **not** readable when this was written; check it before M3.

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

The two pitch rows describe the path used when a track has **no** Basic Pitch notes. With notes, the source pitch is good but the follower's lag remains.

## Perceptual basis

Only claims that change the design. Spec 009's section still applies.

1. **Two auditory stores.** Cowan (1984; reviewed in Li & Cowan 2015, 2019): a literal store under about 300 ms, then an analysed store lasting several seconds. → The hot part of the ribbon covers about the first store. The left end is 0.75 s old. Anything longer belongs to the runway.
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
> **Dissent.** Melodic history leaves the screen in under a second. Accepted: String mode is the "now" scale, and the runway is the memory scale.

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
> **Dissent.** The view gives no hint of what comes next. Accepted: the runway shows the future.

One small lead remains, in the line itself: smoothing is zero-phase, so a glide starts a few tens of milliseconds before the note, and out of a rest the line drifts toward the next pitch shortly before it sounds.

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
> **Dissent.** _Simplicity:_ a second rendering stack, with context loss to handle. Accepted; it is one file. WebGL2 support is about 98 % on Android and iOS (web3dsurvey). Without it, hide the entry to String mode; do not ship a second renderer.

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

Hue alone is not a safe identity cue. With lightness given to timbre, today's five hues are 0.040 apart in OKLab at worst (green/yellow, deuteranopia), and the best possible five reach only 0.057. Changing the palette does not solve it. Identity must also come from pitch position, tap-to-focus and lanes.

## Settings

One set, `STRING_MODE` in `flowParams.ts`, with every parameter documented. There are no presets. The prototype's "One note, eight timbres" is the test to judge timbre by: pitch and measured loudness stay the same, so any visible change is timbre.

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
| Ribbons inside the tilted runway                        | Pitch needs the vertical axis there; the runway stays the chunk-scale view                               |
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
| Stopped means still                            | Two frames 500 ms apart are identical; idle-frame test passes with `?string` on                    | e2e             |
| Beam strikes the ribbon                        | A steady tone's contact is within 3 px of its ribbon; silence leaves only the faint line           | e2e readback    |
| Song length does not matter                    | 60-minute synthetic track: feature texture ≤ 5 MB, view not empty at 0:10, 25.7 s, 30:00 and 59:50 | e2e readback    |
| Drag direction                                 | Dragging left raises the time, right lowers it; momentum continues after release                   | e2e             |
| Context loss recovers                          | `WEBGL_lose_context`, then non-empty readback                                                      | e2e             |
| 60 fps on a mid-range phone at 8 tracks        | On-device profile                                                                                  | profiling issue |
| It reads as pulses in still ribbons            | Owner, on a phone                                                                                  | human QA        |

Slide share: for luminance frames `a`, `b` 1/30 s apart, with `gx` the mean horizontal gradient and `gt = b − a`, it is `(Σ gx·gt)² / (Σ gx² · Σ gt²)`.

## Performance budget

Test load: 8 tracks (two of them with chords), 390×844 at DPR 2, in String mode. "Now" is measured on the modules alone, so the limits leave room for the app around them.

**Checked by the agent, in CI**

| What                                         | Limit                                                               | Now                              |
| -------------------------------------------- | ------------------------------------------------------------------- | -------------------------------- |
| Script per frame, CPU throttled 4×           | Median ≤ 2 ms, p95 ≤ 4 ms                                           | Under 0.1 ms, not throttled      |
| Draw calls per frame                         | 1                                                                   | 1                                |
| Paused for 2 s                               | 0 draws, 0 uploads                                                  | App wiring, not built            |
| The view not shown (runway or String mode)   | 0 draws, 0 uploads                                                  | App wiring, not built            |
| React commits caused by the view, 10 s play  | 0                                                                   | App wiring, not built            |
| Memory growth over 60 s of play, after GC    | ≤ 1 MB                                                              | Not measured                     |
| Feature texture, 3 and 60 minutes            | The same size, ≤ 5 MB for 32 lines                                  | 3.1 MB                           |
| Upload per frame while playing               | ≤ 64 KB                                                             | 33 KB                            |
| Longest main-thread task from preparing data | ≤ 50 ms for a 10-minute song, throttled 4×                          | About 70 ms per ribbon, too slow |
| Extra analysis time                          | ≤ 10 % on top of the CQT                                            | 4 %                              |
| Added code                                   | Loaded only when String mode opens, ≤ 20 KB gzip without the worker | 11 KB                            |
| Clock                                        | Drawn time within one frame of engine time minus output latency     | App wiring, not built            |

Preparing data is the one known miss. Build the ribbon and echo lines in the analysis worker and transfer the buffers.

CI draws in software, so frame rate and GPU time measured there mean nothing. Do not assert or report them.

**Checked by the owner, on a phone**

| What                                  | Limit                                            |
| ------------------------------------- | ------------------------------------------------ |
| Frames on time over 5 minutes of play | ≥ 95 % at 60 fps, none longer than 50 ms         |
| Sharpness                             | Still DPR 2 after 5 minutes: no step-down needed |
| Sound                                 | No dropouts that the runway does not also have   |
| Beam against sound                    | No visible lag on the phone's own speaker        |

To make this readable without tools, show frames on time (%), longest frame, script per frame and current DPR in the existing log overlay while String mode plays.

## Milestones

Start from `master` with the patch applied, not from #594. That PR stays open as reference and is closed when M3 lands.

1. **Tap and features.** Add an optional per-frame magnitude callback to `analyseCQTChunked`; run `PerceptualAnalyser` in `spectrogram.worker.ts`; return features with the analysis result. Checks: byte equality; feature test on `test-tone-10s`, `test-click-120bpm`, `test-chirp-10s`.
2. **Persistence.** `percepts` store, `DB_VERSION` 5, in `TRACK_DATA_STORES`. `restoreOrExtractPercepts()` from **both** branches of `loadOrAnalyse`. Tracks saved before this have no frames, so they need one full CQT, run at idle.
3. **View behind `?string`.** `StringMode.tsx` registered with `timelineRenderLoop`, outside the tilt. Port from #594: the entry flag, lazy loading, resize dirty flag, opacity tiers and paint order. Layers come from Basic Pitch notes through `buildVoiceLines`, else from the sieve, and are built in the worker (see Performance budget). Clock: `playback.getEngineTime()` minus the context's `outputLatency`. Add context loss, a resolution step-down, and the readback helper.
4. **Beam.** Drawn by the renderer already. Hide the old playhead and meter in this view, and reuse `BeatPulse` for the brightness of the resting line if the owner likes it.
5. **Interaction.** Scrub through an invisible native horizontal scroll container over the view (decision 7), about 110 px per second, following spec 002's scrub contract: `scrollLeft = time × 110`, so dragging left moves forward in time and right moves back. Track input events, never `scroll` events, to tell the user from the loop. No zoom. Tap plays. Fader gain → `2^(dB/10)` through `updateLayers`. Edit-mode focus dims others. Reduced motion: `flare`, `pulse`, `ripple` and `simmer` at 0.
6. **In the app.** A toolbar toggle switches between the runway and String mode and replaces `?string`. The runway stays the default until the owner has tried this on a phone. The choice is remembered. The view not shown does no work per frame. File the on-device profiling and human-QA issues; `/kb write`; mark spec 009 Superseded.
7. **Recording.** Live path: `push` per frame, a causal pitch pick in place of Viterbi. The picture needs no change.

M1 and M3's renderer work can run in parallel; M4 and M5 both need M3.

## Guardrails

- Ribbons, grain and drums never travel sideways. Only pulses move, and only left of the beam.
- Right of the beam is plain wire, level with it. Never show anything that is still to come.
- The beam is powered by sound. In silence it is a faint line.
- Nothing moves unless audio time moves. No free-running clocks, no `Math.random`.
- Hue is the track. Never pitch, never loudness.
- Timbre is one even quality of the ribbon. Never draw partials, strands or anything countable.
- Loudness alone sets the resting width. Attacks may swell it as they pass.
- `STRING_MODE` and the numbers in `perceptualFeatures.ts` are settled. If a check fails, fix the cause or report it; do not tune them to pass.

## Open questions

1. **Is 0.75 s of history enough** on a tablet or desktop, where the left side is wide? One parameter, `travel`.
2. **Should the resting line pulse with the beat?** See M4.
3. **Polyphonic stems without notes** follow one line only. Is that acceptable until Basic Pitch finishes?
4. **Light theme.** `screen` on a light ground does nothing. Proposal: this view is always dark.
5. **Pan** stays unencoded until #168.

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
