import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe('gestureHints', () => {
  it('names the next gesture that was never used, also after a reload', async () => {
    const { getHint, markGestureUsed, signals } =
      await import('../gestureHints');
    const next = () => getHint('edit', signals.usedGestures.value);
    expect(getHint(null, new Set())).toBeNull();
    expect(next()).toContain('Pinch');
    markGestureUsed('track');
    markGestureUsed('pinch');
    expect(next()).toContain('sideways');

    vi.resetModules();
    const reloaded = await import('../gestureHints');
    const { usedGestures } = reloaded.signals;
    expect(reloaded.getHint('edit', usedGestures.value)).toContain('sideways');
    reloaded.markGestureUsed('swipe');
    reloaded.markGestureUsed('hold');
    expect(reloaded.getHint('edit', usedGestures.value)).toBeNull();
  });

  it('starts anew if what was stored cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem('mawimbi-used-gestures', '{');
    const { signals } = await import('../gestureHints');
    expect(signals.usedGestures.value.size).toBe(0);
    expect(console.warn).toHaveBeenCalled();
  });
});
