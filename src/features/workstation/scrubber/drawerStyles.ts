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
