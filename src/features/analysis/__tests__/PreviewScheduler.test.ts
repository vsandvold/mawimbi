import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EFFECT_AMOUNTS } from '../../tracks/EffectsChain';
import {
  computePreviewWindowPlan,
  PREVIEW_PREROLL_SECONDS,
  PREVIEW_THROTTLE_MS,
  PREVIEW_WINDOW_MAX_SECONDS,
  type PreviewDeps,
  PreviewScheduler,
} from '../effectsPreview';

const audioBuffer = { duration: 60 } as AudioBuffer;
const visible = { startSeconds: 10, endSeconds: 40 };
const space = (amount: number) => ({
  ...DEFAULT_EFFECT_AMOUNTS,
  space: amount,
});

describe('computePreviewWindowPlan', () => {
  it('limits the window, and starts early to warm up the reverb', () => {
    expect(computePreviewWindowPlan(visible, 60)).toEqual({
      outputStartSeconds: 10,
      outputDurationSeconds: PREVIEW_WINDOW_MAX_SECONDS,
      prerollSeconds: PREVIEW_PREROLL_SECONDS,
      renderStartSeconds: 10 - PREVIEW_PREROLL_SECONDS,
      renderDurationSeconds:
        PREVIEW_PREROLL_SECONDS + PREVIEW_WINDOW_MAX_SECONDS,
    });
  });

  it('does not read before the start of the track', () => {
    expect(
      computePreviewWindowPlan({ startSeconds: 0.5, endSeconds: 5 }, 60),
    ).toMatchObject({ prerollSeconds: 0.5, renderStartSeconds: 0 });
  });

  it.each([
    [70, 90],
    [-20, -5],
  ])('has no plan for %d to %d s of a minute', (startSeconds, endSeconds) => {
    expect(computePreviewWindowPlan({ startSeconds, endSeconds }, 60)).toBe(
      null,
    );
  });
});

describe('PreviewScheduler', () => {
  const features = { count: 1 } as never;
  const deps = {
    renderOfflineWindow: vi.fn<PreviewDeps['renderOfflineWindow']>(),
    analysePercepts: vi.fn<PreviewDeps['analysePercepts']>(),
    setPreview: vi.fn<PreviewDeps['setPreview']>(),
  };
  const renderedAmounts = () =>
    deps.renderOfflineWindow.mock.calls.map(([, amounts]) => amounts.space);

  let scheduler: PreviewScheduler;
  const drag = (amount: number) =>
    scheduler.schedule(audioBuffer, space(amount), visible, null);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    deps.renderOfflineWindow.mockResolvedValue(audioBuffer);
    deps.analysePercepts.mockResolvedValue(features);
    scheduler = new PreviewScheduler(deps);
  });
  afterEach(() => vi.useRealTimers());

  it('previews at once, and then the newest amount per window', async () => {
    [10, 50, 90].forEach(drag);
    expect(renderedAmounts()).toEqual([10]);
    await vi.advanceTimersByTimeAsync(2 * PREVIEW_THROTTLE_MS);
    expect(renderedAmounts()).toEqual([10, 90]);
  });

  it('tells where the preview begins', async () => {
    drag(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.setPreview).toHaveBeenCalledExactlyOnceWith({
      features,
      startSeconds: 10,
    });
  });

  it('shows nothing that was still being made when the drag ended', async () => {
    drag(10);
    drag(50);
    scheduler.clear();
    await vi.advanceTimersByTimeAsync(2 * PREVIEW_THROTTLE_MS);
    expect(renderedAmounts()).toEqual([10]);
    expect(deps.setPreview).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  // `cancel()` without options ends a throttled function for good.
  it('previews the next drag, too', async () => {
    drag(10);
    scheduler.clear();
    await vi.advanceTimersByTimeAsync(PREVIEW_THROTTLE_MS);
    drag(50);
    await vi.advanceTimersByTimeAsync(PREVIEW_THROTTLE_MS);
    expect(renderedAmounts()).toEqual([10, 50]);
    expect(deps.setPreview).toHaveBeenLastCalledWith({
      features,
      startSeconds: 10,
    });
  });

  it('only warns when a preview fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    deps.renderOfflineWindow.mockRejectedValue(new Error('no context'));
    drag(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(warn).toHaveBeenCalledOnce();
    expect(deps.setPreview).not.toHaveBeenCalled();
  });
});
