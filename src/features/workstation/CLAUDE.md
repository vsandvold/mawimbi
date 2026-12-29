# Traps in `workstation/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## Mixer displays tracks in reverse order

`Mixer.tsx` reverses the track array for visual stacking. Drag-and-drop indices are converted back before editing with `MOVE_TRACK`, so callers always deal with logical (non-reversed) indices.

## @dnd-kit is PointerSensor only

`Mixer.tsx` registers only `PointerSensor` (not `MouseSensor` or `TouchSensor`), intentionally, to unify pointer events across devices.

## What is selected follows from the beam, and only its kind is stored

`selection/extent.ts` holds the kind of part (all, section, phrase, note). Which one it is follows from `transportTime`, so stopping, scrubbing and stepping all select, and nothing can disagree with the picture. Only the zoom changes the kind, through `PartFinder.onZoom`, and it always comes from the user: nothing in the app may zoom by itself, or it would select something else. Only while an edit is played, or where two notes begin together, `useNoteEditing` pins one.

A part rests with its end at the beam, but 0.04 s before it (`getRest`), because at the end itself the next one is selected. Whatever moves the borders of parts (`shiftSections`, On beat) has to move the beam along, or the selection jumps to a neighbour. An edit is played when the clips have changed, not when a button is tapped, which is why undo is heard too. Which track it is about is `trackInFocus`: it lasts as long as the project is open, and changes nothing one hears. The mix is in focus until a track is chosen (`isMixInFocus`), and `trackInFocus` then still names a track, for the agent. In e2e tests, `openSheet` and `openEffects` therefore go to the newest track first.

## A change that is dragged is not an edit until the finger lifts

`usePartChanges` works out each value from the clips as they were when the drag began (`plan`), and only the picture shows it, through `clipsPreview`. So whatever reads `track.clips` while a finger is down gets the old ones. Everything that ends a drag without a release has to end in `revert`, and so does any change of the song from elsewhere: that is what `basis` is for. What a tap does goes the same way without the preview. `DrawerSlider` always ends a drag with `onCommit` or `onCancel`, unlike a Radix slider (below).

## CSS Grid items get z-index stacking contexts; absolutely-positioned pseudo-elements don't

A grid item's `z-index` — even `0`, even with no `position` set — creates a stacking context per the CSS Grid spec; an absolutely-positioned `::before`/`::after` sibling with `z-index: auto` does **not**, and paints in plain DOM order instead of sharing the items' level. So any absolutely-positioned overlay inside a `z-index`-using grid/flex container needs an explicit `z-index` above the items'. An asymmetric bug of this kind shipped once (fixed in PR #456).

## Two single-class modifiers on the same element don't "compose" — the later-declared one wins

When JS applies two modifier classes of equal specificity to one element (e.g. a "muted" and an "in the background" class, both setting `opacity`), CSS doesn't merge or prioritize by "logical" intent — whichever rule is declared later in the stylesheet wins outright for that property, regardless of which class name reads as more specific in the component. A combined selector (`.a.b { ... }`) has strictly higher specificity than either alone and wins independent of declaration order — use it whenever two modifier classes can legitimately land on the same element and one must dominate. Caught in code review before shipping (spec 004 milestone 2, #490).

## Radix Slider's `onValueCommit` is not a release event

It only fires when the _released_ value differs from the value at drag-_start_ (`@radix-ui/react-slider`'s `handleSlideEnd` compares against `valuesBeforeSlideStartRef`, not "did any movement happen") — press the thumb and release without moving, and it never fires (empirically confirmed across five release variants). The same comparison also means a **round-trip drag** — away from a value and back down to that exact value before releasing — never fires it either, even though the interaction clearly "changed the value" while in progress; this is not just the zero-movement case, and is easy to miss because nothing about the app's own code hints at it (confirmed only by reading Radix's source and reproducing with a real drag in the browser, not by unit tests — kb/verification.md). Never use it as the "end" edge of press-driven UI state (the stuck timeline-focus bug) or as the sole teardown trigger for anything that must always clear when a drag ends (the stuck live-preview-overlay bug, mawimbi#551). Drive begin/end from the pointer lifecycle instead: `pointerdown` (primary button only — a right-click's pointerup is swallowed by the context menu) paired with `pointerup`/`pointercancel`/`lostpointercapture` on a wrapper (they bubble out of Radix's pointer capture), plus an unmount cleanup for the component disappearing mid-press. The pattern is in `useChannelControls.ts` + `Channel.tsx`'s `.channel__volume` wrapper. The mixer's faders are the last to need it: the drawers Edit and Effects use `DrawerSlider`, which ends each drag with `onCommit` or `onCancel`. When something _external_ interrupts a fader's drag (the drawer force-closing mid-press, e.g. arming for recording), `useChannelControls.ts` (#493 and its follow-up) saves it by a dirty flag that an unmount effect flushes.

## Radix Slider must be `value`-controlled, not `defaultValue`, once anything external can change its bound value

`defaultValue` only seeds the initial render — Radix owns the thumb position internally after mount and ignores further `defaultValue` changes, even though a `value` _prop_ passed on every render would update. This is invisible until something other than the user's own drag needs to move the slider: `Channel.tsx`'s volume fader shipped as `defaultValue={[volume]}` and worked fine because nothing but the user's own drag ever changed `volume` — until undo/redo needed to revert a committed volume change and the fader silently stayed put while the audio and every other read of the signal updated correctly (the signal write itself was never in question; only the rendered thumb position was stale). Switched to `value={[volume]}`; the round-trip (`onValueChange` → write the live signal → re-render via `@preact/signals-react`'s auto-tracking → fresh `value` prop) already works because the component re-renders reactively on the signal write, so controlling the slider costs nothing during a normal drag — it only matters for external updates. Any slider bound to a signal that undo/redo, restore, or another user's action can update out from under the current interaction needs to be controlled from the start.

## Never put a `<button>` in a `<label>` that also holds a Radix control — the label forwards every click to it

A `<label>` resolves its _control_ to its first **labelable** descendant (`button`, `input`, `select`, `textarea`, …), and a click anywhere in the label that isn't interactive content fires a synthetic click on that control. Radix's slider root is a `<span role="slider">` — **not** interactive content and not labelable — so a label wrapping one is inert _until_ a labelable element joins it, at which point every click and drag on the slider (and on the label's own text) silently activates that element. Shipped exactly once: the effects drawer's row was a `<label>`, and adding the Echo subdivision buttons made `label.control` the quarter-note button, so every Echo fader drag toggled tempo sync — changing the audible delay, adding an undo entry and kicking off an offline re-render (#560, `/code-review` on PR #582). **jsdom does not model this forwarding** (`element.click()` on the slider span does nothing), so it cannot be caught by unit tests behaviourally; check it in e2e. Reproduced in Chromium against a minimal `label > span[role=slider] + button` page before fixing.

## A Radix Slider caches its bounding rect at slide start — any layout change mid-drag corrupts the mapping

`SliderHorizontal` stores the slider's `ClientRect` in a ref on slide start and clears it only on slide end, so every pointer event for the rest of that gesture maps to a value through the _old_ geometry. Anything that resizes the slider mid-drag — a sibling mounting next to it, a container reflow — silently skews the committed value with no error: the effects drawer's subdivision control appearing when a tempo estimate lands (tens of seconds after upload, i.e. while a user is plausibly already dragging) narrowed the Echo slider, and a release at the visible right end committed ~66 instead of 100 (#560, `/code-review` on PR #582). Hold layout that depends on async state until the gesture ends. (`DrawerSlider` measures itself at every move, so the effects drawer no longer has to.)

## A CSS Grid `auto` track does not collapse its gap when it holds nothing

An empty `auto` track has zero width but the `gap` _before_ it still applies, so an extra column on a rule shared by several rows shortens the content of the others by the gap. Measured in Chromium (#560, `/code-review` on PR #582). Put the extra track on a modifier class of the row that has the item.

## `pointer-events: none` hides from pointers only

A control behind an "hidden" overlay class that only sets `pointer-events: none` (e.g. the toolbar's `toolbar-sheet--hidden` while a content sheet is open) is still focusable and keyboard-activatable — Enter/Space on the focused button fires its `onClick`. Don't treat "behind an open sheet" as unreachable; state that must survive such activation needs its own guard (the stale-edit-focus bug fixed in the #488 tuning session). In e2e, `locator.evaluate((el) => el.click())` models this keyboard path through a pointer-blocked element.
