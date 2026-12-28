# Traps in `timeline/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## A React state update inside `useTimelineScroll` kills the timeline's signal subscriptions

Adding _any_ `useState` whose setter fires from an effect in this hook (directly, or via a hook it calls) once left the component around it no longer re-rendering on `playbackState` changes: the audio engine keeps responding while the component reads stale values, which is the #114 class. Even a bailed-out update (setting the same value) did it. It surfaces as unrelated-looking assertion failures (`isPlaying` still true), never as a reactivity error (#571). Every piece of state this hook needs is therefore held in refs; per-frame consumers derive what they need without React.
