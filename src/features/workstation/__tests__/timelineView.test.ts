import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PROJECT = '/project/test-id';

describe('chooseTimelineView', () => {
  beforeEach(() => {
    vi.resetModules(); // what the browser can do is asked once
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('is String mode, whatever the project', async () => {
    const { chooseTimelineView } = await load({ hasWebGL2: true });
    window.history.pushState({}, '', PROJECT);

    expect(chooseTimelineView()).toBe('string');
  });

  it('is the runway where WebGL2 is missing', async () => {
    const { chooseTimelineView } = await load({ hasWebGL2: false });

    expect(chooseTimelineView()).toBe('runway');
  });

  it('is the runway when the address asks for it', async () => {
    const { chooseTimelineView } = await load({ hasWebGL2: true });
    window.history.pushState({}, '', `${PROJECT}?runway`);

    expect(chooseTimelineView()).toBe('runway');
  });

  it('stays on the runway once String mode could not draw', async () => {
    const { chooseTimelineView, giveUpStringMode } = await load({
      hasWebGL2: true,
    });
    expect(chooseTimelineView()).toBe('string');
    giveUpStringMode();

    expect(chooseTimelineView()).toBe('runway');
  });

  it('gives back the context it asked with', async () => {
    const loseContext = vi.fn();
    const { chooseTimelineView } = await load({ hasWebGL2: true, loseContext });
    chooseTimelineView();
    chooseTimelineView();

    expect(loseContext).toHaveBeenCalledTimes(1);
  });
});

function load({ hasWebGL2 = true, loseContext = vi.fn() }) {
  const context = { getExtension: () => ({ loseContext }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    hasWebGL2 ? context : null) as never);
  return import('../timelineView');
}
