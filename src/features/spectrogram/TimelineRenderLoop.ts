// Single shared rAF loop for every spectrogram canvas (mawimbi#541, spec 006
// milestone 4) — replaces N always-on per-track loops (one per mounted
// `Spectrogram`), each of which independently re-derived the same scroll
// position and runway CSS geometry every frame even while nothing on screen
// was changing. `Spectrogram` registers a callback pair on mount and
// unregisters on unmount; this module owns the one `requestAnimationFrame`.

import { spectrogramStats } from './SpectrogramStats';

const SCRUBBER_CLASS = 'scrubber';
const PHANTOM_SCROLLER_SELECTOR = '.scrubber__phantom';

/**
 * The canvas window's scroll/geometry-derived span, shared by every
 * registered track this frame — computed once per active frame rather than
 * once per track. Each track's own on-screen position additionally depends
 * on its container's layout offset, which is per-track and stays inside
 * that track's own measure/write callbacks (`getContentOffsetTop` in
 * `Spectrogram.tsx`).
 */
export type SharedCanvasWindow = {
  width: number;
  height: number;
  contentTop: number;
};

export type TimelineRenderCallback = {
  /**
   * True only for a recording track: its buffer accumulates one frame of
   * live audio data per rAF tick regardless of whether anything else this
   * frame looks idle — skipping ticks here would silently drop samples.
   */
  bypassIdle?: boolean;
  /**
   * True for String mode, whose canvas is not part of the scroll content.
   * While only such callbacks are registered, a frame reads neither the
   * scroll position nor the runway's CSS geometry.
   */
  ignoresWindow?: boolean;
  /**
   * Cheap, DOM-free peek at whether this callback's own inputs (tiles
   * identity, pixels-per-second, note count, …) changed since its last
   * draw. Used only to decide whether the frame as a whole is idle; the
   * callback's own `write` phase still re-checks before actually drawing.
   */
  peekDirty: () => boolean;
  /** All DOM reads for this callback, run before any callback's `write`. */
  measure: (win: SharedCanvasWindow) => void;
  /** All DOM writes for this callback, run after every callback's `measure`. */
  write: (win: SharedCanvasWindow) => void;
};

/**
 * Layout position of an element within the scrubber's scroll content.
 * Walks offsetParents up to the scrubber; `offsetTop` ignores transforms,
 * so this measures the untranslated content position regardless of the
 * offset stage's current translateY.
 *
 * This is the one DOM read the shared window can't hoist — every
 * registered element has its own container position — so it stays a
 * per-callback read, confined to each registration's `measure` phase. It
 * lives here rather than in `Spectrogram.tsx` because the rhythm overlay
 * (spec 008 M3) needs the identical measurement against the identical
 * scroll-content coordinate space; two copies of this walk drifting apart
 * would misalign the beat rungs from the tiles they annotate.
 */
export function getContentOffsetTop(container: HTMLElement): number {
  let top = 0;
  let el: HTMLElement | null = container;
  while (el && !el.classList.contains(SCRUBBER_CLASS)) {
    top += el.offsetTop;
    el = el.offsetParent as HTMLElement | null;
  }
  return top;
}

/**
 * Reads the phantom scroller's `scrollTop` — the cheapest possible signal
 * that "something moved" (no `getComputedStyle`, no layout). Doesn't force
 * layout, so this is safe to read every frame even when otherwise idle.
 */
function readPhantomScrollTop(): number {
  const phantom = document.querySelector(
    PHANTOM_SCROLLER_SELECTOR,
  ) as HTMLElement | null;
  return phantom?.scrollTop ?? 0;
}

/**
 * The more expensive geometry read (`getComputedStyle` for the runway's CSS
 * custom properties) — done at most once per active frame, replacing what
 * used to be once per mounted track. Mirrors the pre-#541 per-track
 * `getCanvasWindow` minus the per-track `containerTop` term.
 */
function computeSharedCanvasWindow(scrollTop: number): SharedCanvasWindow {
  if (import.meta.env.DEV) spectrogramStats.incrementWindowReads();

  const scrubber = document.querySelector(
    `.${SCRUBBER_CLASS}`,
  ) as HTMLElement | null;
  const width = scrubber?.clientWidth ?? window.innerWidth;
  const fallbackHeight = scrubber?.clientHeight ?? window.innerHeight;

  let windowTop = 0;
  let windowBottom = fallbackHeight;
  if (scrubber) {
    const styles = getComputedStyle(scrubber);
    const top = parseFloat(styles.getPropertyValue('--runway-window-top'));
    const bottom = parseFloat(
      styles.getPropertyValue('--runway-window-bottom'),
    );
    if (Number.isFinite(top) && Number.isFinite(bottom) && bottom > top) {
      windowTop = top;
      windowBottom = bottom;
    }
  }

  return {
    width,
    height: Math.ceil(windowBottom - windowTop),
    contentTop: scrollTop + windowTop,
  };
}

const NO_WINDOW: SharedCanvasWindow = { width: 0, height: 0, contentTop: 0 };

class TimelineRenderLoop {
  // Partitioned at register/unregister time (not per-frame) so `runFrame`
  // never allocates — it only iterates these two live collections.
  private normalCallbacks = new Map<symbol, TimelineRenderCallback>();
  private bypassCallbacks = new Map<symbol, TimelineRenderCallback>();
  private rafId: number | null = null;
  private lastScrollTop: number | null = null;
  private windowReaders = 0;

  /** Registers a callback pair and returns an unregister function. */
  register(callback: TimelineRenderCallback): () => void {
    const id = Symbol('timeline-render-loop-callback');
    const target = callback.bypassIdle
      ? this.bypassCallbacks
      : this.normalCallbacks;
    target.set(id, callback);
    if (!callback.ignoresWindow) this.windowReaders++;
    this.ensureRunning();
    return () => {
      if (target.delete(id) && !callback.ignoresWindow) this.windowReaders--;
      if (this.normalCallbacks.size === 0 && this.bypassCallbacks.size === 0) {
        this.stop();
      }
    };
  }

  /**
   * Runs one frame. Exposed (not private) so unit tests can drive frames
   * deterministically instead of racing real `requestAnimationFrame` timing.
   */
  runFrame(): void {
    if (this.normalCallbacks.size === 0 && this.bypassCallbacks.size === 0) {
      return;
    }

    const needsWindow = this.windowReaders > 0;
    const scrollTop = needsWindow ? readPhantomScrollTop() : 0;
    let anyDirty = scrollTop !== this.lastScrollTop;

    if (!anyDirty) {
      for (const callback of this.normalCallbacks.values()) {
        if (callback.peekDirty()) {
          anyDirty = true;
          break;
        }
      }
    }

    // Idle frame: nothing global changed and no recording track needs its
    // per-tick accumulation — return without any further DOM access.
    if (!anyDirty && this.bypassCallbacks.size === 0) return;

    this.lastScrollTop = scrollTop;
    const win = needsWindow ? computeSharedCanvasWindow(scrollTop) : NO_WINDOW;

    // Every callback's measure runs before any callback's write, whether or
    // not `normalCallbacks` participates this frame.
    for (const callback of this.bypassCallbacks.values()) callback.measure(win);
    if (anyDirty) {
      for (const callback of this.normalCallbacks.values())
        callback.measure(win);
    }

    for (const callback of this.bypassCallbacks.values()) callback.write(win);
    if (anyDirty) {
      for (const callback of this.normalCallbacks.values()) callback.write(win);
    }
  }

  private ensureRunning(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      this.runFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /** Stops the rAF chain once the last callback unregisters, so the loop
   * doesn't keep polling `document.querySelector` forever on pages with no
   * mounted `Spectrogram` (e.g. after navigating away from every project). */
  private stop(): void {
    if (this.rafId === null) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }
}

// One shared instance — every mounted `Spectrogram` (including the
// recording track) registers with this, matching the singleton pattern
// `spectrogramStats` already uses in this feature.
export const timelineRenderLoop = new TimelineRenderLoop();
export default TimelineRenderLoop;
