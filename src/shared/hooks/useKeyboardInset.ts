import { useEffect, useState } from 'react';

/**
 * How many pixels of the page the on-screen keyboard covers. Phones lay it
 * over the page, so what is fixed to the bottom disappears behind it.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      // When the user zooms in, the viewport shrinks without a keyboard.
      const isZoomed = viewport.scale > 1.01;
      const covered = window.innerHeight - viewport.offsetTop - viewport.height;
      setInset(isZoomed ? 0 : Math.max(0, Math.round(covered)));
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return inset;
}
