# Traps in `stringmode/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Unmounting the timeline must not stop a track's analysis

`useTrackAnalysis` does more than feed the picture: it restores or runs the percepts, melody and rhythm of its track, and tempo, effects and persistence depend on that. Every track needs one mounted component that calls it, also when there is nothing to draw on (no WebGL2). That is `StringTrack`, which renders nothing (#614).

## A coarser line knows what is to come

Zoomed out, the renderer reads lines whose frames stand for 0.2 s or 1.6 s and keep the loudest moment in them (`withCoarser`). The frame that the beam is in may hold a sound that has not been heard yet. So the shader reads the line itself for as long as such a frame is not over (`coarseFrame`). Anything new that reads the coarser lines needs the same check, because nothing may show ahead of the beam (spec 014).

## The reference pictures are of the renderer before it could zoom out

`e2e/__screenshots__/string-mode-zoom.spec.ts/` shows String mode as the owner settled it, at the default zoom and closer. A change that fails there changes that look. Update them only if the owner asked for another look.

## Over a tint, the canvas has no ground of its own

While Edit or Effects is open, the background is `TrackTint`, an element below the canvas. The canvas is then black (white on paper), and `StringStage` sets `mix-blend-mode` on its box in the same frame. So a pixel read from the canvas does not tell the colour on the screen: take a screenshot for that, as `drawer-gestures.spec.ts` does. The box also carries the transform of `useStretchWithPanel`. An element with a transform keeps what is in it from blending with what is below, so the blend mode has to be on that same element.

## Light is turned into ink at the very end

In the light theme the ground is white, tracks take light away (`ZERO, ONE_MINUS_SRC_COLOR`), and `uPaper` is 1. The shader reads it in one place, after `light` is complete. So a change to the picture has to be made above that, in light, and the light theme follows by itself. Light that turns white becomes deeper ink there, which is how the beam, a brilliant core and the selection show on paper. `themes.spec.ts` compares both pictures pixel by pixel.
