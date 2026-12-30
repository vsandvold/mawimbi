import { type CSSProperties } from 'react';

/**
 * When the drawer is open, shrinks an `inset: 0` overlay's clickable/visible
 * area to what the drawer leaves visible. The stage and the scroller over it
 * share this, so that they cannot drift apart.
 */
export function getDrawerBottomStyle(
  drawerHeight: number,
): CSSProperties | undefined {
  if (drawerHeight <= 0) return undefined;
  return { bottom: fromBottom(drawerHeight) };
}

/** The drawer itself is above the system's swipe bar. */
function fromBottom(drawerHeight: number): string {
  return `calc(${drawerHeight}px + var(--screen-bottom))`;
}
