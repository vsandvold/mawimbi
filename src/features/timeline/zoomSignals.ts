import { signal, type ReadonlySignal } from '@preact/signals-react';

// String mode's look is settled for this zoom (`atZoom`).
export const DEFAULT_PIXELS_PER_SECOND = 200;
/** A short song can be zoomed out to here at least. See `setWidestZoom`. */
export const MIN_PIXELS_PER_SECOND = 50;
export const MAX_PIXELS_PER_SECOND = 800;
const ZOOM_STEP_FACTOR = 1.5;

const _pixelsPerSecond = signal(DEFAULT_PIXELS_PER_SECOND);
const _widestZoom = signal(MIN_PIXELS_PER_SECOND);

// Narrow channel for reactive consumers (hooks)
export const signals = {
  pixelsPerSecond: _pixelsPerSecond as ReadonlySignal<number>,
  widestZoom: _widestZoom as ReadonlySignal<number>,
};

// Plain getter for non-reactive consumers (tests, workflows)
export function getPixelsPerSecond(): number {
  return _pixelsPerSecond.value;
}

export function zoomIn(): void {
  _pixelsPerSecond.value = clampZoom(_pixelsPerSecond.value * ZOOM_STEP_FACTOR);
}

export function zoomOut(): void {
  _pixelsPerSecond.value = clampZoom(_pixelsPerSecond.value / ZOOM_STEP_FACTOR);
}

export function setZoom(value: number): void {
  _pixelsPerSecond.value = clampZoom(value);
}

/**
 * The zoom that shows the whole song, which only the view knows. The zoom
 * itself stays as the user left it, even if it is beyond that now.
 */
export function setWidestZoom(pixelsPerSecond: number): void {
  _widestZoom.value = Math.min(pixelsPerSecond, MIN_PIXELS_PER_SECOND);
}

export function resetZoom(): void {
  _pixelsPerSecond.value = DEFAULT_PIXELS_PER_SECOND;
  _widestZoom.value = MIN_PIXELS_PER_SECOND;
}

function clampZoom(value: number): number {
  return Math.min(Math.max(value, _widestZoom.value), MAX_PIXELS_PER_SECOND);
}
