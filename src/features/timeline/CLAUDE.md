# Traps in `timeline/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## A React state update inside `useTimelineScroll` kills the timeline's signal subscriptions

Adding _any_ `useState` whose setter fires from an effect in this hook (directly, or via a hook it calls) once left the component around it no longer re-rendering on `playbackState` changes: the audio engine keeps responding while the component reads stale values, which is the #114 class. Even a bailed-out update (setting the same value) did it. It surfaces as unrelated-looking assertion failures (`isPlaying` still true), never as a reactivity error (#571). Every piece of state this hook needs is therefore held in refs; per-frame consumers derive what they need without React.

## What the browser may do with a touch is fixed when the finger lands

`touch-action` is read once, at the touch's start. With `pan-x`, the browser can take a finger away at any later moment to scroll, and what it held is dropped (`pointercancel`). So while Edit or Effects is open the timeline has `touch-action: none`, and `useDragScroll` moves it. Without a drawer the browser scrolls, with its own momentum. A change to one way of scrolling has to be tried with the other as well (`e2e/drawer-gestures.spec.ts`).

## A scroll position is whole pixels, a rest is an exact time

Zoomed out, a pixel is a second or more. Where a swipe comes to rest is therefore passed on as a time (`scroller.moveTo`), and `readTime` gives that very time back until somebody scrolls or zooms. Working it out from `scrollLeft` instead ends in the part beside the one that was meant.

## A timer can go before the touch that should have stopped it

When the page is busy, as it is for up to 1.5 s in software rendering when playback starts, a `pointerup` waits, and a `setTimeout` that has become due can run before it. A tap to pause with Edit open became a hold that way, and the song went on. A timer that a touch should cancel therefore checks how late it is, and lets what is waiting go first (`liftUnlessReleased` in `useTimelineGesture.ts`).
