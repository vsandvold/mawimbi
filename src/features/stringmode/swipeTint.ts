// Moves the strip of `TrackTint` with a finger, without React.

export function followFinger(strip: HTMLElement | null, upPx: number): void {
  if (!strip) return;
  strip.dataset.swiped = '';
  strip.style.setProperty('--swiped', `${upPx}px`);
}

/** The rest of the way, or the way back, is a transition. */
export function letGoOfTint(strip: HTMLElement | null): void {
  if (!strip) return;
  delete strip.dataset.swiped;
  strip.style.removeProperty('--swiped');
}
