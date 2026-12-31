import { type RefObject, useLayoutEffect, useState } from 'react';

/** As the panel itself in `BottomSheet.css`. */
const TIMING: KeyframeAnimationOptions = { duration: 250, easing: 'ease-out' };

/** px that a finger holds the panel higher than it rests. Null when let go. */
type PanelDrag = number | null;
type Listener = (drag: PanelDrag) => void;

const listeners = new Set<Listener>();

/** Runs per frame, so it goes to the elements and not through React. */
export function reportPanelDrag(drag: PanelDrag): void {
  for (const listener of listeners) listener(drag);
}

/**
 * How a transform shows an element elsewhere than it rests. Both are in px, down
 * from the top of the screen or from any other place that stays.
 */
type Motion = {
  getRest: (element: HTMLElement, coveredHeight: number) => number;
  transformTo: (shown: number, rest: number) => string;
  readShown: (matrix: DOMMatrix, rest: number) => number;
};

const MOVE: Motion = {
  getRest: (_, coveredHeight) => -coveredHeight,
  transformTo: (shown, rest) => `translateY(${shown - rest}px)`,
  readShown: ({ f }, rest) => rest + f,
};

const STRETCH: Motion = {
  // Transforms do not count here.
  getRest: (element) => element.offsetHeight,
  transformTo: (shown, rest) =>
    rest > 0 ? `scaleY(${Math.max(0, shown) / rest})` : 'none',
  readShown: ({ d }, rest) => rest * d,
};

/** For what stands on the panel, and is anchored to the bottom of the screen. */
export function useMoveWithPanel(
  ref: RefObject<HTMLElement | null>,
  /** What it is anchored above. */
  coveredHeight: number,
): void {
  useMotionWithPanel(ref, coveredHeight, MOVE);
}

/**
 * For what reaches from the top of the screen down to the panel, or to what
 * stands on it.
 */
export function useStretchWithPanel(
  ref: RefObject<HTMLElement | null>,
  /** What is covered at the bottom. */
  coveredHeight: number,
): void {
  useMotionWithPanel(ref, coveredHeight, STRETCH);
}

function useMotionWithPanel(
  ref: RefObject<HTMLElement | null>,
  coveredHeight: number,
  motion: Motion,
): void {
  const [follower] = useState(() => new PanelFollower(motion));
  useLayoutEffect(() => follower.follow(ref.current!), [follower, ref]);
  useLayoutEffect(
    () => follower.goTo(coveredHeight),
    [follower, coveredHeight],
  );
}

/**
 * The layout gives the element its new place at once, and it is only shown on
 * its way there, by a transform. So there is no layout, and no new size of a
 * canvas, in each frame, and at rest there is no transform at all.
 */
class PanelFollower {
  private element!: HTMLElement;
  private animation: Animation | null = null;
  private coveredHeight = 0;
  private rest = 0;
  private screen = 0;

  constructor(private readonly motion: Motion) {}

  /**
   * Keeps the element, because a panel can tell of its end after React has
   * emptied the refs, when all of the page goes at once.
   */
  follow(element: HTMLElement): () => void {
    this.element = element;
    element.style.transformOrigin = 'top';
    window.addEventListener('resize', this.measure);
    listeners.add(this.handleDrag);
    return () => {
      window.removeEventListener('resize', this.measure);
      listeners.delete(this.handleDrag);
    };
  }

  /** The layout is there already. */
  goTo(coveredHeight: number): void {
    const shown = this.getShown();
    const { screen } = this;
    this.coveredHeight = coveredHeight;
    this.measure();
    // A screen that was turned is no motion of the panel.
    this.settleFrom(screen === this.screen ? shown : this.rest);
  }

  private handleDrag = (drag: PanelDrag): void => {
    const { rest, motion, element } = this;
    if (drag !== null) {
      this.animation?.cancel();
      element.style.transform = motion.transformTo(rest - drag, rest);
    } else if (element.style.transform) {
      // Only what a finger has moved has a way to go.
      this.settleFrom(this.getShown());
    }
  };

  private measure = (): void => {
    this.rest = this.motion.getRest(this.element, this.coveredHeight);
    this.screen = window.innerHeight;
  };

  private getShown(): number {
    const { transform } = getComputedStyle(this.element);
    if (!transform || transform === 'none') return this.rest;
    return this.motion.readShown(new DOMMatrix(transform), this.rest);
  }

  private settleFrom(shown: number): void {
    const { rest, motion, element } = this;
    this.animation?.cancel();
    element.style.transform = '';
    if (shown === rest) return;
    this.animation = element.animate(
      [
        { transform: motion.transformTo(shown, rest) },
        { transform: motion.transformTo(rest, rest) },
      ],
      TIMING,
    );
  }
}
