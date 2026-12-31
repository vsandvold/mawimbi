# Traps in `workstation/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Mixer displays tracks in reverse order

`Mixer.tsx` reverses the track array for visual stacking. Drag-and-drop indices are converted back before editing with `MOVE_TRACK`, so callers always deal with logical (non-reversed) indices.

## @dnd-kit is PointerSensor only

`Mixer.tsx` registers only `PointerSensor` (not `MouseSensor` or `TouchSensor`), intentionally, to unify pointer events across devices.

## What is selected follows from the beam, and only its kind is stored

`selection/extent.ts` holds the kind of part (all, section, phrase, note). Which one it is follows from `transportTime`, so stopping, scrubbing and stepping all select, and nothing can disagree with the picture. Only the zoom changes the kind, through `PartFinder.onZoom`, and it always comes from the user: nothing in the app may zoom by itself with `setZoom`, or it would select something else. What follows a pinch (`stringmode/useZoomSettle`) uses `settleZoom`, which selects nothing. Only while an edit is played, or where two notes begin together, `useNoteEditing` pins one.

A part rests with its end at the beam, but 0.04 s before it (`getRest`), because at the end itself the next one is selected. Whatever moves the borders of parts (`shiftSections`, On beat) has to move the beam along, or the selection jumps to a neighbour. An edit is played when the clips have changed, not when a button is tapped, which is why undo is heard too. Which track it is about is `trackInFocus`: it lasts as long as the project is open, and changes nothing one hears. The mix is in focus until a track is chosen (`isMixInFocus`), and `trackInFocus` then still names a track, for the agent. In e2e tests, `openSheet` and `openEffects` therefore go to the newest track first.

## A change that is dragged is not an edit until the finger lifts

`usePartChanges` works out each value from the clips as they were when the drag began (`plan`), and only the picture shows it, through `clipsPreview`. So whatever reads `track.clips` while a finger is down gets the old ones. Everything that ends a drag without a release has to end in `revert`, and so does any change of the song from elsewhere: that is what `basis` is for. Fades are previewed as curves (`useCurvesPreview`). What a tap does goes the same way without the preview. The timeline reports only how far the finger went; which change that is, `usePartChanges` knows from `mode`, so a new kind of drag needs nothing in `timeline/`. The slider always ends a drag with `onCommit` or `onCancel`, which Radix alone does not (below).

## A panel is moved by a transform, so `position: fixed` in it is not fixed to the screen

The panel becomes what `fixed` is measured from. The label above a slider's thumb was drawn 570 px too low, out of sight, once the panels moved to Base UI (#729). Whatever has to be placed on the screen from inside a panel goes to `document.body` by a portal. jsdom does not show it, so check the place in an e2e test.

The dock with the toolbar has a transform while it moves, so the same holds there.

## What moves with a panel hears of a drag through `panelMotion`

`onHeightChange` tells only where a panel rests. While a finger drags it, `shared/bottomSheet/panelMotion.ts` tells the elements directly, once per frame and without a render. Something new that stands on the panel is anchored to the bottom and uses `useMoveWithPanel`, and what reaches down to it `useStretchWithPanel`. With `onHeightChange` alone it would stay behind until the finger lets go.

## CSS Grid items get z-index stacking contexts; absolutely-positioned pseudo-elements don't

A grid item's `z-index` — even `0`, even with no `position` set — creates a stacking context per the CSS Grid spec; an absolutely-positioned `::before`/`::after` sibling with `z-index: auto` does **not**, and paints in plain DOM order instead of sharing the items' level. So any absolutely-positioned overlay inside a `z-index`-using grid/flex container needs an explicit `z-index` above the items'. An asymmetric bug of this kind shipped once (fixed in PR #456).

## Two single-class modifiers on the same element don't "compose" — the later-declared one wins

When JS applies two modifier classes of equal specificity to one element (e.g. a "muted" and an "in the background" class, both setting `opacity`), CSS doesn't merge or prioritize by "logical" intent — whichever rule is declared later in the stylesheet wins outright for that property, regardless of which class name reads as more specific in the component. A combined selector (`.a.b { ... }`) has strictly higher specificity than either alone and wins independent of declaration order — use it whenever two modifier classes can legitimately land on the same element and one must dominate. Caught in code review before shipping (spec 004 milestone 2, #490).

## Every slider is `shared/ui/slider.tsx`, and the traps of Radix are handled there

It is Radix with a label above the thumb, a reason when it cannot be used, an uneven scale (`even`), and a reliable end. Do not use the primitive elsewhere, and do not end a drag with its `onValueCommit`:

- It is silent when the released value is the one that the drag began with: also after a press without a move, and after a drag there and back. State that began with the press then stays (the timeline focus, mawimbi#551).
- It fires in the same way when the drag was interrupted.

So `Slider` ends a drag by `pointerup`, `pointercancel`, `lostpointercapture` or its own unmount, and calls `onCommit` or `onCancel` if anything was changed. `Channel.tsx` does the same for the focus of its track, with a wrapper, because that begins with the press and not with a change. Closing the panel under a finger is an interruption: the volume goes back.

The value has to be controlled. With `defaultValue`, undo moved the sound and left the thumb where it was.

## Never put a `<button>` in a `<label>` that also holds a Radix control — the label forwards every click to it

A `<label>` resolves its _control_ to its first **labelable** descendant (`button`, `input`, `select`, `textarea`, …), and a click anywhere in the label that isn't interactive content fires a synthetic click on that control. Radix's slider root is a `<span role="slider">` — **not** interactive content and not labelable — so a label wrapping one is inert _until_ a labelable element joins it, at which point every click and drag on the slider (and on the label's own text) silently activates that element. Shipped exactly once: the effects drawer's row was a `<label>`, and adding the Echo subdivision buttons made `label.control` the quarter-note button, so every Echo fader drag toggled tempo sync — changing the audible delay, adding an undo entry and kicking off an offline re-render (#560, `/code-review` on PR #582). **jsdom does not model this forwarding** (`element.click()` on the slider span does nothing), so it cannot be caught by unit tests behaviourally; check it in e2e. Reproduced in Chromium against a minimal `label > span[role=slider] + button` page before fixing.

## A Radix Slider caches its bounding rect at slide start — any layout change mid-drag corrupts the mapping

`SliderHorizontal` stores the slider's `ClientRect` in a ref on slide start and clears it only on slide end, so every pointer event for the rest of that gesture maps to a value through the _old_ geometry. Anything that resizes the slider mid-drag — a sibling mounting next to it, a container reflow — silently skews the committed value with no error: the effects drawer's subdivision control appearing when a tempo estimate lands (tens of seconds after upload, i.e. while a user is plausibly already dragging) narrowed the Echo slider, and a release at the visible right end committed ~66 instead of 100 (#560, `/code-review` on PR #582). Hold layout that depends on async state until the gesture ends.

## A CSS Grid `auto` track does not collapse its gap when it holds nothing

An empty `auto` track has zero width but the `gap` _before_ it still applies, so an extra column on a rule shared by several rows shortens the content of the others by the gap. Measured in Chromium (#560, `/code-review` on PR #582). Put the extra track on a modifier class of the row that has the item.

## `pointer-events: none` hides from pointers only

A class that only sets `pointer-events: none` leaves a control focusable, and Enter fires its `onClick` (the stale-edit-focus bug of #488). The toolbar behind an open panel is therefore `inert` as well. Do the same for anything else that is covered.
