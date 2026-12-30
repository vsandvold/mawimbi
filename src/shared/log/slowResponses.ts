// Taps and drags that the app was slow to answer. A phone has no devtools, and
// nobody can tell from "it hangs" which button did it, and for how long. So
// each one is logged, with the name of what was touched.
//
// The browser's own Event Timing leaves out the moves of a finger, so this
// watches the frames instead: while a script is at work, there is none.

/** From about here on, a drag no longer follows the finger. */
const SLOW_DRAG_MS = 100;
/** https://web.dev/articles/inp calls this good for a tap. */
const SLOW_RELEASE_MS = 200;
/** What a tap sets off can begin a few frames after it. */
const WATCH_AFTER_RELEASE_MS = 1000;
const MS_PER_SECOND = 1000;
const CONTROLS =
  'button, a, input, textarea, [role="button"], [role="menuitem"], [data-slot="slider"]';
const LONGEST_NAME = 40;

type Watch = {
  name: string;
  lastFrame: number;
  releasedAt: number | null;
  slowSteps: number[];
  slowestAfterRelease: number;
};

/** To be called once. Returns what ends it. */
export function logSlowResponses(): () => void {
  let watch: Watch | null = null;
  let frame = 0;

  const press = (event: PointerEvent) => {
    finish();
    watch = {
      name: getName(event.target),
      lastFrame: performance.now(),
      releasedAt: null,
      slowSteps: [],
      slowestAfterRelease: 0,
    };
    frame = requestAnimationFrame(checkFrame);
  };

  const release = () => {
    if (watch) watch.releasedAt ??= performance.now();
  };

  const checkFrame = () => {
    if (!watch) return;
    const now = performance.now();
    noteFrame(watch, now);
    const { releasedAt } = watch;
    if (releasedAt !== null && now - releasedAt > WATCH_AFTER_RELEASE_MS) {
      finish();
    } else {
      frame = requestAnimationFrame(checkFrame);
    }
  };

  const finish = () => {
    cancelAnimationFrame(frame);
    const message = watch && describe(watch);
    watch = null;
    if (message) console.warn(message);
  };

  /** A page in the background gets no frames, which says nothing. */
  const leave = () => {
    if (!document.hidden) return;
    cancelAnimationFrame(frame);
    watch = null;
  };

  // Before the app's own listeners, whose work is what is measured.
  const options = { capture: true, passive: true };
  window.addEventListener('pointerdown', press, options);
  window.addEventListener('pointerup', release, options);
  window.addEventListener('pointercancel', release, options);
  document.addEventListener('visibilitychange', leave);
  return () => {
    leave();
    finish();
    window.removeEventListener('pointerdown', press, options);
    window.removeEventListener('pointerup', release, options);
    window.removeEventListener('pointercancel', release, options);
    document.removeEventListener('visibilitychange', leave);
  };
}

function noteFrame(watch: Watch, now: number): void {
  const { lastFrame, releasedAt } = watch;
  watch.lastFrame = now;
  if (releasedAt === null) {
    const gap = now - lastFrame;
    if (gap >= SLOW_DRAG_MS) watch.slowSteps.push(gap);
    return;
  }
  const gap = now - Math.max(lastFrame, releasedAt);
  watch.slowestAfterRelease = Math.max(watch.slowestAfterRelease, gap);
}

function describe(watch: Watch): string | null {
  const { name, slowSteps, slowestAfterRelease } = watch;
  const parts: string[] = [];
  if (slowSteps.length > 0) {
    const longest = formatDuration(Math.max(...slowSteps));
    const times = slowSteps.length === 1 ? 'once' : `${slowSteps.length} times`;
    parts.push(`held up ${times} while touched, longest ${longest}`);
  }
  if (slowestAfterRelease >= SLOW_RELEASE_MS) {
    const duration = formatDuration(slowestAfterRelease);
    parts.push(`${duration} after letting go`);
  }
  return parts.length > 0 ? `Slow: ${name}, ${parts.join(', ')}` : null;
}

function getName(target: EventTarget | null): string {
  if (!(target instanceof Element)) return 'the page';
  const control = target.closest(CONTROLS);
  if (!control) return 'the page';
  const labelled = control.hasAttribute('aria-label')
    ? control
    : control.querySelector('[aria-label]');
  const name =
    labelled?.getAttribute('aria-label') ||
    control.getAttribute('title') ||
    control.textContent?.trim() ||
    control.tagName.toLowerCase();
  return `"${name.slice(0, LONGEST_NAME)}"`;
}

const formatDuration = (ms: number) =>
  ms < MS_PER_SECOND
    ? `${Math.round(ms)} ms`
    : `${(ms / MS_PER_SECOND).toFixed(1)} s`;
