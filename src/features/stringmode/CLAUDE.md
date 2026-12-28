# Traps in `stringmode/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Unmounting the timeline must not stop a track's analysis

`useTrackAnalysis` does more than feed the picture: it restores or runs the percepts, melody and rhythm of its track, and tempo, effects and persistence depend on that. Every track needs one mounted component that calls it, also when there is nothing to draw on (no WebGL2). That is `StringTrack`, which renders nothing (#614).

## A coarser line knows what is to come

Zoomed out, the renderer reads lines whose frames stand for 0.2 s or 1.6 s and keep the loudest moment in them (`withCoarser`). The frame that the beam is in may hold a sound that has not been heard yet. So the shader reads the line itself for as long as such a frame is not over (`coarseFrame`). Anything new that reads the coarser lines needs the same check, because nothing may show ahead of the beam (spec 014).

## The reference pictures are of the renderer before it could zoom out

`e2e/__screenshots__/string-mode-zoom.spec.ts/` shows String mode as the owner settled it, at the default zoom and closer. A change that fails there changes that look. Update them only if the owner asked for another look.
