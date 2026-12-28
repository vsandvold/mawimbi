# Traps in `stringmode/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Unmounting the timeline must not stop a track's analysis

`useTrackAnalysis` does more than feed the picture: it restores or runs the percepts, melody and rhythm of its track, and tempo, effects and persistence depend on that. Every track needs one mounted component that calls it, also when there is nothing to draw on (no WebGL2). That is `StringTrack`, which renders nothing (#614).
