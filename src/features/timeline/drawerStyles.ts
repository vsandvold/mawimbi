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
  return { bottom: `${drawerHeight}px` };
}

export function getZoomControlsStyle(drawerHeight: number): CSSProperties {
  return {
    ...baseTransformStyle,
    transform: `translateY(-${drawerHeight}px)`,
  };
}

/** Clear of the song strip, and of the buttons that float over the drawer. */
const STRIP_BOTTOM_PX = 62;
const FLOATING_TOOLBAR_PX = 64;

export function getTrackSwitcherStyle(drawerHeight: number): CSSProperties {
  return {
    top: `${STRIP_BOTTOM_PX}px`,
    bottom: `${drawerHeight + FLOATING_TOOLBAR_PX}px`,
  };
}
