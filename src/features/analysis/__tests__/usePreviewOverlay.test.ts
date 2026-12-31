import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  DEFAULT_EFFECT_AMOUNTS,
  hashEffectAmounts,
  type EffectAmounts,
} from '../../tracks/EffectsChain';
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
const DRY = DEFAULT_EFFECT_AMOUNTS;
const overlay = { features, startSeconds: 2 };

const service = vi.hoisted(() => ({
  analysisWorker: { analyseWindow: vi.fn() },
}));
vi.mock('../../audio/useAudioService', () => ({
  useAudioService: () => service,
}));
const renderTrackOfflineWindow = vi.hoisted(() => vi.fn());
vi.mock('../../tracks/renderTrackOffline', () => ({
  renderTrackOfflineWindow,
}));

beforeEach(() => {
  service.analysisWorker.analyseWindow.mockResolvedValue(features);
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
  rerender({ analysed: DRY, committed: AMOUNTS });
  act(() => requestTrackPreview(TRACK, { ...AMOUNTS, space: 80 }));
  await waitFor(() => expect(result.current.previewOverlay).toBeDefined());
  rerender({ analysed: AMOUNTS, committed: AMOUNTS });
  expect(result.current.previewOverlay).toBeDefined();
});

// Analysing a whole track again can take many seconds.
it('shows a commit on the screen first, until the whole track is there', async () => {
  const { result, rerender } = mount();
  rerender({ analysed: DRY, committed: AMOUNTS });
  await waitFor(() => expect(result.current.previewOverlay).toEqual(overlay));
  expect(renderTrackOfflineWindow.mock.lastCall![1]).toEqual(AMOUNTS);

  rerender({ analysed: AMOUNTS, committed: AMOUNTS });
  expect(result.current.previewOverlay).toBeUndefined();
});

it('does not go back to the old picture when a drag is committed', async () => {
  const { result, rerender } = mount();
  act(() => requestTrackPreview(TRACK, AMOUNTS));
  await waitFor(() => expect(result.current.previewOverlay).toBeDefined());
  act(() => {
    rerender({ analysed: DRY, committed: AMOUNTS });
    clearTrackPreview(TRACK);
  });
  expect(result.current.previewOverlay).toBeDefined();
});

// Its notes would still be drawn at the old pitch.
it('waits for the whole track after a change of pitch', () => {
  const { rerender } = mount();
  rerender({ analysed: DRY, committed: DRY, pitchSemitones: 3 });
  expect(renderTrackOfflineWindow).not.toHaveBeenCalled();
});

type Props = {
  analysed: EffectAmounts;
  committed: EffectAmounts;
  pitchSemitones?: number;
};

function mount() {
  const hook = renderHook(
    ({ analysed, committed, pitchSemitones = 0 }: Props) =>
      usePreviewOverlay(
        TRACK,
        audioBuffer,
        {
          percepts: features as never,
          effectsParamsHash: hashEffectAmounts(analysed),
          pitchSemitones: 0,
        },
        { effects: committed, echoSync: null, pitchSemitones, isVoice: false },
      ),
    { initialProps: { analysed: DRY, committed: DRY } as Props },
  );
  hook.result.current.reportVisibleWindow({ startSeconds: 2, endSeconds: 8 });
  return hook;
}
