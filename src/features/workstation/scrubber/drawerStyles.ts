import { type CSSProperties } from 'react';

const baseTransformStyle = {
  willChange: 'transform',
  transition: 'transform 0.25s ease-out',
};

/**
 * When the drawer is open, shrinks an `inset: 0` overlay's clickable/visible
 * area to the same drawer-adjusted visible box `useScrubberGeometry` solves
 * against — shared by every such overlay so they can't drift out of sync
 * with each other or with the geometry itself. String mode's stage is one of
 * them, too.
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
