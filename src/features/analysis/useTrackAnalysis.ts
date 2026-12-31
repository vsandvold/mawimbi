import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAudioService } from '../audio/useAudioService';
import {
  loadMelodyData,
  loadPerceptsData,
  loadRhythmData,
  saveMelodyData,
  savePerceptsData,
  saveRhythmData,
} from '../storage/ProjectStorageService';
import { type EchoSync } from '../tracks/echoSync';
import {
  DEFAULT_EFFECT_AMOUNTS,
  type EffectAmounts,
  hashEffectAmounts,
} from '../tracks/EffectsChain';
import renderTrackOffline from '../tracks/renderTrackOffline';
import { type TrackSound } from '../tracks/TrackPitch';
import { type TrackId } from '../tracks/types';
import { type TrackAnalysis } from './TrackAnalysisCache';

/** Quick commits, as from undo and redo, are analysed once. */
export const EFFECTS_REFRESH_DEBOUNCE_MS = 400;

const DRY_EFFECTS_HASH = hashEffectAmounts(DEFAULT_EFFECT_AMOUNTS);

/**
 * What is known about a track's sound, from this session, from IndexedDB or
 * from a new analysis, in that order. Percepts are analysed again after an
 * effect is committed and when the shifted `sound` is there. Melody and rhythm
 * come from the original, dry audio, once.
 */
export function useTrackAnalysis(
  trackId: TrackId,
  original: AudioBuffer | undefined,
  sound: TrackSound | null | undefined,
  effects: EffectAmounts = DEFAULT_EFFECT_AMOUNTS,
  echoSync: EchoSync | null = null,
): TrackAnalysis | undefined {
  const { trackAnalysis, analysisWorker } = useAudioService();
  const audioBuffer = sound?.audioBuffer;
  const pitchSemitones = sound?.semitones;
  const effectsHash = hashEffectAmounts(
    effects,
    echoSync,
    pitchSemitones,
    sound?.isVoice,
  );

  useEffect(() => {
    if (!original || !audioBuffer) return;
    const known = trackAnalysis.get(trackId);
    if (known?.effectsParamsHash === effectsHash) return;

    // The next commit, or the track's removal, cancels this one wherever it
    // is, so an old result can never land after a newer one.
    const cancellation = new AbortController();
    const { signal } = cancellation;

    const analyse = async () => {
      const isDry = hashEffectAmounts(effects, echoSync) === DRY_EFFECTS_HASH;
      const heard = isDry
        ? audioBuffer
        : await renderTrackOffline(audioBuffer, effects, echoSync, signal);
      if (signal.aborted) return;
      const features = await analysisWorker.analysePercepts(heard, signal);
      if (signal.aborted) return;
      console.log(`[percepts] Analysed ${features.count} frames of ${trackId}`);
      trackAnalysis.setPercepts(trackId, features, effectsHash, pitchSemitones);
      persist(
        'percepts',
        savePerceptsData({ trackId, features, effectsParamsHash: effectsHash }),
      );
    };

    const load = async () => {
      // One row each, because any of them can be missing: the page closed
      // before it was written, or the write failed.
      const [percepts, melody, rhythm] = await Promise.all([
        loadPerceptsData(trackId),
        loadMelodyData(trackId),
        loadRhythmData(trackId),
      ]);
      if (signal.aborted) return;
      if (percepts?.effectsParamsHash === effectsHash) {
        const { features } = percepts;
        console.log(`[percepts] Restored ${features.count} frames`);
        trackAnalysis.setPercepts(
          trackId,
          features,
          effectsHash,
          pitchSemitones,
        );
      } else {
        await analyse();
        if (signal.aborted) return;
      }

      // These finish even if another commit comes meanwhile.
      if (melody) trackAnalysis.setMelody(trackId, withoutKey(melody));
      else void extractMelody();
      if (rhythm) trackAnalysis.setRhythm(trackId, withoutKey(rhythm));
      else void extractRhythm();
    };

    // Without the check, a track that was deleted meanwhile would leave a row
    // behind that nothing ever deletes (mawimbi#540).
    const isDeleted = () => trackAnalysis.get(trackId) === undefined;

    const extractMelody = async () => {
      try {
        const melody = await analysisWorker.extractMelody(original);
        if (isDeleted()) return;
        trackAnalysis.setMelody(trackId, melody);
        persist('melody', saveMelodyData({ trackId, ...melody }));
      } catch (error) {
        warn('melody', 'Extraction failed', error);
      }
    };

    const extractRhythm = async () => {
      try {
        const rhythm = await analysisWorker.extractRhythm(original);
        if (isDeleted()) return;
        trackAnalysis.setRhythm(trackId, rhythm);
        persist('rhythm', saveRhythmData({ trackId, ...rhythm }));
      } catch (error) {
        warn('rhythm', 'Extraction failed', error);
      }
    };

    const timer = setTimeout(
      () => {
        (known ? analyse() : load()).catch((error) => {
          if (!signal.aborted) warn('percepts', 'Analysis failed', error);
        });
      },
      known ? EFFECTS_REFRESH_DEBOUNCE_MS : 0,
    );
    return () => {
      cancellation.abort();
      clearTimeout(timer);
    };
    // `effectsHash` stands for `effects` and `echoSync`, whose identities
    // change without their values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trackId,
    original,
    audioBuffer,
    effectsHash,
    trackAnalysis,
    analysisWorker,
  ]);

  const subscribe = useCallback(
    (onChange: () => void) => trackAnalysis.subscribe(trackId, onChange),
    [trackAnalysis, trackId],
  );
  return useSyncExternalStore(subscribe, () => trackAnalysis.get(trackId));
}

/** A row that is not written costs the next visit an analysis, no more. */
function persist(name: string, saving: Promise<void>): void {
  saving.catch((error) => warn(name, 'Could not be stored', error));
}

function warn(name: string, what: string, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error);
  console.warn(`[${name}] ${what}: ${detail}`);
}

/** What a row holds about its track, equal to what was once analysed. */
function withoutKey<Row extends { trackId: TrackId }>(row: Row) {
  const { trackId, ...data } = row;
  void trackId;
  return data;
}
