import { describe, expect, it, vi } from 'vitest';
import { spectrogramStats } from '../SpectrogramStats';
import { timelineRenderLoop } from '../TimelineRenderLoop';

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

const register = (ignoresWindow: boolean) => {
  const write = vi.fn();
  const unregister = timelineRenderLoop.register({
    ignoresWindow,
    peekDirty: () => true,
    measure: () => {},
    write,
  });
  return { write, unregister };
};

describe('a callback that ignores the runway window', () => {
  it('draws without a single read of the layout', async () => {
    const incrementReads = vi.spyOn(spectrogramStats, 'incrementWindowReads');
    const { write, unregister } = register(true);
    await nextFrame();
    await nextFrame();
    unregister();

    expect(write).toHaveBeenCalled();
    expect(incrementReads).not.toHaveBeenCalled();
  });

  it('leaves the window to the callbacks that need it', async () => {
    const incrementReads = vi.spyOn(spectrogramStats, 'incrementWindowReads');
    const first = register(true);
    const second = register(false);
    await nextFrame();
    await nextFrame();
    first.unregister();
    second.unregister();

    expect(incrementReads).toHaveBeenCalled();
  });
});
