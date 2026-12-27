import { type MelodyData } from '../transcription/MelodyExtractor';
import { type RhythmData } from '../rhythm/RhythmAnalyser';
import { type PerceptualFeatures } from '../stringmode/perceptualFeatures';
import { ORIGINAL_PITCH } from '../tracks/pitch';
import { type TrackId } from '../tracks/types';

export type TrackAnalysis = {
  // What String mode draws from (spec 010, decision 6). Follows the sound,
  // effects included, unlike melody and rhythm.
  percepts: PerceptualFeatures;
  /** The effects the percepts were made with (`hashEffectAmounts`). */
  effectsParamsHash: string;
  /** How far the sound of the percepts is shifted. The notes never are. */
  pitchSemitones: number;
  melody?: MelodyData;
  rhythm?: RhythmData;
};

type Listener = (analysis: TrackAnalysis) => void;

/**
 * What is known about the sound of every loaded track. An analysis is never
 * edited but replaced, so React and `subscribe` can compare by reference.
 *
 * It starts with the percepts and ends with `invalidate`, when the track is
 * deleted. That makes it the sign that a track is still there, for work that
 * finishes late: melody and rhythm of a track without one are dropped.
 */
class TrackAnalysisCache {
  private analyses = new Map<TrackId, TrackAnalysis>();
  private listeners = new Map<TrackId, Set<Listener>>();

  get(trackId: TrackId): TrackAnalysis | undefined {
    return this.analyses.get(trackId);
  }

  getPercepts(trackId: TrackId): PerceptualFeatures | undefined {
    return this.get(trackId)?.percepts;
  }

  getMelody(trackId: TrackId): MelodyData | undefined {
    return this.get(trackId)?.melody;
  }

  getRhythm(trackId: TrackId): RhythmData | undefined {
    return this.get(trackId)?.rhythm;
  }

  /** Melody and rhythm come from the original, so they stay. */
  setPercepts(
    trackId: TrackId,
    percepts: PerceptualFeatures,
    effectsParamsHash: string,
    pitchSemitones = ORIGINAL_PITCH,
  ): void {
    this.set(trackId, {
      ...this.get(trackId),
      percepts,
      effectsParamsHash,
      pitchSemitones,
    });
  }

  setMelody(trackId: TrackId, melody: MelodyData): void {
    const analysis = this.get(trackId);
    if (analysis) this.set(trackId, { ...analysis, melody });
  }

  setRhythm(trackId: TrackId, rhythm: RhythmData): void {
    const analysis = this.get(trackId);
    if (analysis) this.set(trackId, { ...analysis, rhythm });
  }

  /** Calls back with every new analysis of the track. Returns the way out. */
  subscribe(trackId: TrackId, listener: Listener): () => void {
    const listeners = this.listeners.get(trackId) ?? new Set();
    this.listeners.set(trackId, listeners);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  invalidate(trackId: TrackId): void {
    this.analyses.delete(trackId);
  }

  invalidateAll(): void {
    this.analyses.clear();
  }

  private set(trackId: TrackId, analysis: TrackAnalysis): void {
    this.analyses.set(trackId, analysis);
    this.listeners.get(trackId)?.forEach((listener) => listener(analysis));
  }
}

export default TrackAnalysisCache;
