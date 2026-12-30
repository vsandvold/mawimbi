import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

/** As the panel itself in `BottomSheet.css`. */
const MOTION: KeyframeAnimationOptions = { duration: 250, easing: 'ease-out' };

/** px that a finger holds the panel higher than it rests. Null when let go. */
type PanelDrag = number | null;
type Listener = (drag: PanelDrag) => void;

const listeners = new Set<Listener>();

/** Runs per frame, so it goes to the elements and not through React. */
export function reportPanelDrag(drag: PanelDrag): void {
  for (const listener of listeners) listener(drag);
}

function followPanelDrag(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * For what stands on the panel. While a finger moves the panel, the element has
 * `--panel-drag`, for its transform, and no transition that would lag behind.
 */
export function usePanelDrag(ref: RefObject<HTMLElement | null>): void {
  useEffect(
    () =>
      followPanelDrag((drag) => {
        const { style } = ref.current!;
        if (drag === null) {
          style.removeProperty('--panel-drag');
          style.transitionDuration = '';
        } else {
          style.setProperty('--panel-drag', `${drag}px`);
          style.transitionDuration = '0s';
        }
      }),
    [ref],
  );
}

/**
 * For what reaches from the top of the screen down to the panel, or to what
 * stands on it. The element gets its new height at once, and a transform
 * stretches it from the old one, so that its lower edge moves with the panel
 * without a layout, or another size of a canvas, in each frame.
 */
export function useStretchWithPanel(
  ref: RefObject<HTMLElement | null>,
  /** What is covered at the bottom. */
  coveredHeight: number,
): void {
  const sizeRef = useRef({ height: 0, screen: 0 });
  const animationRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const element = ref.current!;
    element.style.transformOrigin = 'top';
    const before = sizeRef.current;
    const shown = before.height * getStretch(element);
    sizeRef.current = measure(element);
    // A screen that was turned is no motion of the panel.
    const isSameScreen = before.screen === sizeRef.current.screen;
    settle(element, isSameScreen ? shown : 0);
  }, [ref, coveredHeight]);

  useEffect(() => {
    const handleResize = () => {
      sizeRef.current = measure(ref.current!);
    };
    window.addEventListener('resize', handleResize);
    const unfollow = followPanelDrag((drag) => {
      const element = ref.current!;
      const { height } = sizeRef.current;
      if (height === 0) return;
      if (drag === null) {
        // Only what a finger has moved has a way to go.
        if (element.style.transform) {
          settle(element, height * getStretch(element));
        }
        return;
      }
      animationRef.current?.cancel();
      const stretch = Math.max(0, height - drag) / height;
      element.style.transform = `scaleY(${stretch})`;
    });
    return () => {
      window.removeEventListener('resize', handleResize);
      unfollow();
    };
  }, [ref]);

  /** From the height that it is seen with to its own. */
  function settle(element: HTMLElement, shown: number): void {
    const { height } = sizeRef.current;
    animationRef.current?.cancel();
    element.style.transform = '';
    if (shown === 0 || height === 0 || shown === height) return;
    animationRef.current = element.animate(
      [{ transform: `scaleY(${shown / height})` }, { transform: 'scaleY(1)' }],
      MOTION,
    );
  }
}

/** Without transforms, so it is the height at rest. */
function measure(element: HTMLElement) {
  return { height: element.offsetHeight, screen: window.innerHeight };
}

function getStretch(element: HTMLElement): number {
  const { transform } = getComputedStyle(element);
  return transform && transform !== 'none' ? new DOMMatrix(transform).d : 1;
}
