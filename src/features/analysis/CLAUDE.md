# Traps in `analysis/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## A restore path must read each persisted row independently

`useTrackAnalysis` loads a track's percepts, melody and rhythm rows together, but decides about each on its own. The rows are separate fire-and-forget writes, so any of them can be missing. An earlier version looked at the small rows only when the large one was present, and re-ran seconds of essentia (mawimbi#568) and Basic Pitch (#579) on every load, with nothing reporting a problem. A new per-track store needs its own independent read for the same reason: the restore path is the second half of adding a store, not a follow-up.

## Background results reach React only as new objects, through a subscription

`InstrumentClassificationService` is signals-backed, so its results re-render the workstation by themselves. `TrackAnalysisCache` owns no signal: read it through `subscribe` (`useTrackAnalysis` does with `useSyncExternalStore`, `useTempoSync` with one read before subscribing, for data that landed first). Every setter stores a **new** object. A write in place looks to React like no change at all, and the result never reaches the screen although it is cached and saved (#559).
