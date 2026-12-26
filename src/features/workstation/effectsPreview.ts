// Live effects preview while dragging (spec 006 M6, mawimbi#543). While an
// effect slider is held, throttled ticks render and analyse the few seconds
// that are on the screen. The preview is only ever handed to the view, never
// cached or stored, so it cannot be mistaken for a committed result.

import { throttle } from 'throttle-debounce';
import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import { type EffectAmounts } from '../tracks/EffectsChain';
import { type EchoSync } from '../tracks/echoSync';

export const PREVIEW_THROTTLE_MS = 150;
// A tick takes as long as its window: measured at 3.3 s for 12 s of audio,
// far more than the throttle. A shorter window shows less, but shows it sooner.
export const PREVIEW_WINDOW_MAX_SECONDS = 6;
export const PREVIEW_PREROLL_SECONDS = 1;

export type PreviewWindowRequest = {
  /**
   * Visible window, in seconds from this track's own start. May extend
   * before 0 or past the track's duration — `computePreviewWindowPlan`
   * clips both against the track and against `PREVIEW_WINDOW_MAX_SECONDS`.
   */
  startSeconds: number;
  endSeconds: number;
};

export type PreviewWindowPlan = {
  /** Offset into the track's audio to start the offline render, including preroll. */
  renderStartSeconds: number;
  /** Duration of the offline render, including preroll. */
  renderDurationSeconds: number;
  /** Leading portion of the render that exists only to warm reverb/delay state. */
  prerollSeconds: number;
  /** Start of the region actually drawn as the overlay, after preroll is trimmed. */
  outputStartSeconds: number;
  outputDurationSeconds: number;
};

/**
 * Clips the requested visible window to the track's own bounds, caps it to
 * `PREVIEW_WINDOW_MAX_SECONDS`, and prepends up to `PREVIEW_PREROLL_SECONDS`
 * of lead-in (itself clipped so it never reaches before the track's start)
 * to warm reverb/delay state. Returns `null` when the requested window
 * doesn't intersect the track at all — nothing to preview. Pure so the
 * capping behavior is unit-testable without a scheduler instance.
 */
export function computePreviewWindowPlan(
  request: PreviewWindowRequest,
  trackDurationSeconds: number,
): PreviewWindowPlan | null {
  const outputStartSeconds = Math.max(0, request.startSeconds);
  const visibleEndSeconds = Math.min(trackDurationSeconds, request.endSeconds);
  const outputDurationSeconds = Math.min(
    PREVIEW_WINDOW_MAX_SECONDS,
    visibleEndSeconds - outputStartSeconds,
  );
  if (outputDurationSeconds <= 0) return null;

  const prerollSeconds = Math.min(PREVIEW_PREROLL_SECONDS, outputStartSeconds);
  const renderStartSeconds = outputStartSeconds - prerollSeconds;
  const renderDurationSeconds = prerollSeconds + outputDurationSeconds;

  return {
    renderStartSeconds,
    renderDurationSeconds,
    prerollSeconds,
    outputStartSeconds,
    outputDurationSeconds,
  };
}

/** The seconds that sound different, as `TrackSound` takes them. */
export type PreviewOverlay = {
  features: PerceptualFeatures;
  startSeconds: number;
};

export type PreviewDeps = {
  renderOfflineWindow: (
    audioBuffer: AudioBuffer,
    amounts: EffectAmounts,
    plan: PreviewWindowPlan,
    echoSync: EchoSync | null,
  ) => Promise<AudioBuffer>;
  analysePercepts: (audioBuffer: AudioBuffer) => Promise<PerceptualFeatures>;
  setPreview: (overlay: PreviewOverlay | undefined) => void;
};

/** The previews of one track. */
export class PreviewScheduler {
  private latestRequestId = 0;

  /**
   * Throttled, not debounced, so a drag previews as it goes and not only at
   * its end. Runs with the newest amounts when a window has passed.
   */
  readonly schedule = throttle(
    PREVIEW_THROTTLE_MS,
    (
      audioBuffer: AudioBuffer,
      amounts: EffectAmounts,
      request: PreviewWindowRequest,
      echoSync: EchoSync | null,
    ) => {
      this.run(audioBuffer, amounts, request, echoSync).catch((error) =>
        console.warn('[preview] Failed:', error),
      );
    },
  );

  constructor(private readonly deps: PreviewDeps) {}

  /** Ends a drag: the pending tick, the one in flight and the picture go. */
  clear(): void {
    // Without `upcomingOnly` the throttled function would never run again.
    this.schedule.cancel({ upcomingOnly: true });
    this.latestRequestId++;
    this.deps.setPreview(undefined);
  }

  /** For good: nothing runs or arrives after this. */
  dispose(): void {
    this.schedule.cancel();
    this.latestRequestId++;
  }

  private async run(
    audioBuffer: AudioBuffer,
    amounts: EffectAmounts,
    request: PreviewWindowRequest,
    echoSync: EchoSync | null,
  ): Promise<void> {
    const plan = computePreviewWindowPlan(request, audioBuffer.duration);
    if (!plan) return;

    const requestId = ++this.latestRequestId;
    const isStale = () => requestId !== this.latestRequestId;

    const rendered = await this.deps.renderOfflineWindow(
      audioBuffer,
      amounts,
      plan,
      echoSync,
    );
    if (isStale()) return;
    const features = await this.deps.analysePercepts(rendered);
    if (isStale()) return;
    this.deps.setPreview({ features, startSeconds: plan.outputStartSeconds });
  }
}
