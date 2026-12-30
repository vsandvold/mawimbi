import { type CSSProperties } from 'react';

const baseTransformStyle = {
  willChange: 'transform',
  transition: 'transform 0.25s ease-out',
};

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

export function getZoomControlsStyle(drawerHeight: number): CSSProperties {
  return {
    ...baseTransformStyle,
    transform: `translateY(calc(-1 * (${fromBottom(drawerHeight)} + var(--panel-drag, 0px))))`,
  };
}

/** The drawer itself is above the system's swipe bar. */
function fromBottom(drawerHeight: number): string {
  return `calc(${drawerHeight}px + var(--screen-bottom))`;
}
