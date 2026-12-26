import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  clearTrackPreview,
  hasActivePreviewOverlay,
  requestTrackPreview,
} from '../previewOverlayRegistry';
import { usePreviewOverlay } from '../usePreviewOverlay';

const TRACK = 'track-1';
const AMOUNTS = { crush: 0, space: 50, echo: 0, tone: 0 };
const audioBuffer = { duration: 20 } as unknown as AudioBuffer;
const features = { count: 1 };

const service = vi.hoisted(() => ({
  analysisWorker: { analysePercepts: vi.fn() },
}));
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => service,
}));
const renderTrackOfflineWindow = vi.hoisted(() => vi.fn());
vi.mock('../../tracks/renderTrackOffline', () => ({
  renderTrackOfflineWindow,
}));

beforeEach(() => {
  service.analysisWorker.analysePercepts.mockResolvedValue(features);
  renderTrackOfflineWindow.mockResolvedValue(audioBuffer);
});

it('shows how the visible part will sound, until the drag ends', async () => {
  const { result, unmount } = mount();
  act(() => requestTrackPreview(TRACK, AMOUNTS));
  await waitFor(() =>
    expect(result.current.previewOverlay).toEqual({
      features,
      startSeconds: 2,
    }),
  );
  expect(hasActivePreviewOverlay(TRACK)).toBe(true);

  act(() => clearTrackPreview(TRACK));
  expect(result.current.previewOverlay).toBeUndefined();
  expect(hasActivePreviewOverlay(TRACK)).toBe(false);
  unmount();
});

// The second drag on a track usually starts while the first drag's commit
// is still being analysed. That landing must not discard the preview of the
// drag in progress: the thumb may be held still, so nothing would ever
// request another one.
it('keeps the preview of a drag in progress when a commit lands', async () => {
  const { result, rerender } = mount();
  act(() => requestTrackPreview(TRACK, AMOUNTS));
  rerender('committed');
  await waitFor(() => expect(result.current.previewOverlay).toBeDefined());
});

function mount() {
  const hook = renderHook(
    (hash: string) => usePreviewOverlay(TRACK, audioBuffer, hash),
    { initialProps: 'dry' },
  );
  hook.result.current.reportVisibleWindow({ startSeconds: 2, endSeconds: 8 });
  return hook;
}
