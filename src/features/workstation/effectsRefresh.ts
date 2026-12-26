// Debounced, supersede-safe spectrogram refresh — spec 004 M6 (#494).
//
// After an effect-amount commit, the active track's audio is re-rendered
// post-effect (Tone.Offline) and re-analysed through the CQT pipeline. Two
// invariants matter here: one analysis per settled commit (rapid commits
// coalesce, never one re-analysis per slider tick), and a commit that
// arrives while an analysis is already in flight must win — the stale
// result must never land after the newer one.

import { debounce } from 'throttle-debounce';
import {
  savePerceptsData,
  saveSpectrogramData,
} from '../project/ProjectStorageService';
import { toSpectrogramStoreData } from '../spectrogram/useSpectrogramCache';
import { type SpectrogramResult } from '../spectrogram/SpectrogramCache';
import { hashEffectAmounts, type EffectAmounts } from '../tracks/EffectsChain';
import { type EchoSync } from '../tracks/echoSync';
import { type TrackColor, type TrackId } from '../tracks/types';

export const EFFECTS_REFRESH_DEBOUNCE_MS = 400;

export type EffectsRefreshDeps = {
  renderOffline: (
    audioBuffer: AudioBuffer,
    amounts: EffectAmounts,
    echoSync: EchoSync | null,
  ) => Promise<AudioBuffer>;
  analyseToResult: (
    audioBuffer: AudioBuffer,
    color: TrackColor,
  ) => Promise<SpectrogramResult>;
  setEntry: (
    trackId: TrackId,
    result: SpectrogramResult,
    effectsParamsHash: string,
  ) => void;
  // Releases the refreshed entry's raw frames once persisted (spec 006 M3,
  // mawimbi#540) — optional so existing callers/tests that don't care
  // about the memory-bound accounting aren't forced to wire it up.
  releaseFrames?: (trackId: TrackId) => void;
  onRefreshed?: (trackId: TrackId) => void;
};

type Debounced = ((
  audioBuffer: AudioBuffer,
  color: TrackColor,
  amounts: EffectAmounts,
  echoSync: EchoSync | null,
) => void) & { cancel: (options?: { upcomingOnly?: boolean }) => void };

export class EffectsRefreshScheduler {
  private deps: EffectsRefreshDeps;
  private scheduled = new Map<TrackId, Debounced>();
  private latestRequestId = new Map<TrackId, number>();
  private nextRequestId = 0;
  private disposed = false;

  constructor(deps: EffectsRefreshDeps) {
    this.deps = deps;
  }

  // Schedules a refresh for `trackId`. Calling this again for the same
  // track before the debounce window elapses replaces the pending amounts
  // (and audioBuffer/color, though those don't change mid-session) rather
  // than queuing a second run.
  schedule(
    trackId: TrackId,
    audioBuffer: AudioBuffer,
    color: TrackColor,
    amounts: EffectAmounts,
    echoSync: EchoSync | null = null,
  ): void {
    if (this.disposed) return;
    let debounced = this.scheduled.get(trackId);
    if (!debounced) {
      debounced = debounce(
        EFFECTS_REFRESH_DEBOUNCE_MS,
        (
          buffer: AudioBuffer,
          col: TrackColor,
          amt: EffectAmounts,
          sync: EchoSync | null,
        ) => {
          this.run(trackId, buffer, col, amt, sync);
        },
      ) as Debounced;
      this.scheduled.set(trackId, debounced);
    }
    debounced(audioBuffer, color, amounts, echoSync);
  }

  // Cancels any pending debounced runs and stops in-flight runs from
  // committing their result. Call on unmount of whatever owns this
  // scheduler instance.
  dispose(): void {
    this.disposed = true;
    for (const debounced of this.scheduled.values()) debounced.cancel();
    this.scheduled.clear();
  }

  private async run(
    trackId: TrackId,
    audioBuffer: AudioBuffer,
    color: TrackColor,
    amounts: EffectAmounts,
    echoSync: EchoSync | null,
  ): Promise<void> {
    const requestId = ++this.nextRequestId;
    this.latestRequestId.set(trackId, requestId);

    const rendered = await this.deps.renderOffline(
      audioBuffer,
      amounts,
      echoSync,
    );
    if (this.isSuperseded(trackId, requestId)) return;

    const result = await this.deps.analyseToResult(rendered, color);
    if (this.isSuperseded(trackId, requestId)) return;

    const effectsParamsHash = hashEffectAmounts(amounts, echoSync);
    this.deps.setEntry(trackId, result, effectsParamsHash);

    const storeData = toSpectrogramStoreData(trackId, result.data);
    storeData.effectsParamsHash = effectsParamsHash;
    try {
      await Promise.all([
        saveSpectrogramData(storeData),
        result.percepts &&
          savePerceptsData({
            trackId,
            features: result.percepts,
            effectsParamsHash,
          }),
      ]);
    } catch (error) {
      // Persistence failing shouldn't block releasing frames or notifying
      // the hook — the in-memory entry `setEntry` already wrote is still
      // correct and cheap to re-render from IndexedDB next load if this
      // commit never persisted (kb/decisions.md 2026-02-22).
      console.warn(
        `[spectrogram] Failed to persist effects refresh for track ${trackId}:`,
        error,
      );
    }

    // A newer commit for the same track can complete in full (setEntry +
    // persist + releaseFrames + onRefreshed) while this request's own
    // `saveSpectrogramData` above is still pending — re-check supersession
    // before touching the entry again, matching the guards on the two
    // earlier async stages.
    if (this.isSuperseded(trackId, requestId)) return;

    this.deps.releaseFrames?.(trackId);
    this.deps.onRefreshed?.(trackId);
  }

  private isSuperseded(trackId: TrackId, requestId: number): boolean {
    return this.disposed || this.latestRequestId.get(trackId) !== requestId;
  }
}
