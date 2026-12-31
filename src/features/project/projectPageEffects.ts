import { type Curves, getCurvePoints } from '../tracks/curves';
import { getSongEnd } from '../arrange/getSongGrid';
import { getTrackCurvePoints } from '../arrange/curves';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { useTrackService } from '../tracks/useTrackService';
import {
  deleteTrackData,
  loadAudioData,
  loadProject,
  restoreTrackData,
  saveProject,
  type StoredProject,
  type TrackData,
} from '../storage/ProjectStorageService';
import {
  FullScreenHandle,
  useFullScreenHandle,
} from '../../shared/fullscreen/Fullscreen';
import useMessage, { dismissMessage } from '../../shared/message';
import runInLanes from '../../shared/runInLanes';
import { getClips, type Clip } from '../tracks/clips';
import {
  DEFAULT_EFFECT_AMOUNTS,
  EFFECT_ORDER,
  type EffectAmounts,
} from '../tracks/EffectsChain';
import { resolveEchoSync, type EchoSubdivision } from '../tracks/echoSync';
import { isVoice, ORIGINAL_PITCH } from '../tracks/pitch';
import { type TrackTempo } from '../rhythm/tempo';
import { type Track, type TrackId } from '../tracks/types';
import {
  ADD_TRACK,
  createInitialState,
  type ProjectState,
  type ReportedAction,
  SET_INITIAL_VOLUME,
  SET_TRACK_DURATION,
} from './projectPageReducer';
import type ProjectHistory from './ProjectHistory';
import {
  describeStorageFailure,
  useStoreTrackAudio,
} from './useStoreTrackAudio';

export const useUploadFile = (dispatch: React.Dispatch<ReportedAction>) => {
  const trackHook = useTrackService();
  const message = useMessage();
  const storeTrackAudio = useStoreTrackAudio();
  const readersRef = useRef(new Set<FileReader>());

  // A file still being read when the project closes would be added to the
  // project opened next.
  useEffect(() => {
    const readers = readersRef.current;
    return () => readers.forEach((reader) => reader.abort());
  }, []);

  const uploadFile = useCallback(
    (file: File) => {
      const fileName = file.name;
      // Not the file name: uploading a file again must not replace the warning
      // that the first one was not saved.
      const key = `uploadFile-${crypto.randomUUID()}`;
      const reader = new FileReader();
      readersRef.current.add(reader);
      reader.onloadend = () => readersRef.current.delete(reader);
      reader.onabort = () =>
        message(`Stopped adding ${fileName}`, { type: 'info', key });
      reader.onerror = () =>
        message(`Could not add ${fileName}`, { type: 'error', key });
      reader.onload = () => {
        const arrayBuffer = reader.result as ArrayBuffer;
        // Clone before createTrack — decodeAudioData detaches the original
        // ArrayBuffer, making it unusable for IndexedDB storage.
        const audioDataForStorage = arrayBuffer.slice(0);
        trackHook
          .createTrack(arrayBuffer)
          .then(async ({ trackId, initialVolume, duration }) => {
            const storing = storeTrackAudio({
              trackId,
              name: fileName,
              audioData: audioDataForStorage,
              messageKey: key,
            });
            // Stored or not, the track can be used now.
            dispatch([
              ADD_TRACK,
              { trackId, fileName, duration, volume: initialVolume },
            ]);
            if (await storing)
              message(`Added ${fileName}`, { type: 'success', key });
          })
          .catch((error) => {
            message(`Could not add ${fileName}. ${error}`, {
              type: 'error',
              key,
            });
          });
      };
      message(`Adding ${fileName}`, { type: 'loading', key });
      reader.readAsArrayBuffer(file);
    },
    // Hook callbacks reference stable service singletons
    [dispatch], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return uploadFile;
};

export const useTrackSideEffects = (tracks: Track[]) => {
  const trackHook = useTrackService();
  const previousTracksRef = useRef<Track[]>([]);

  useEffect(() => {
    const previousTracks = previousTracksRef.current;
    const prevIds = new Set(previousTracks.map((t) => t.trackId));
    const currIds = new Set(tracks.map((t) => t.trackId));

    // Tracks restored via undo/redo — recreate signals and mixer channels
    for (const track of tracks) {
      if (!prevIds.has(track.trackId)) {
        if (!trackHook.getSignals(track.trackId)) {
          const initialVolume =
            track.volume ?? trackHook.retrieveInitialVolume(track.trackId);
          trackHook.createSignals(
            track.trackId,
            initialVolume,
            track.effects,
            track.mute,
            track.solo,
            resolveEchoSync(track.echoSync, track.tempo),
          );
        }
        if (!trackHook.retrieveChannel(track.trackId)) {
          trackHook.recreateChannel(
            track.trackId,
            track.pitchSemitones,
            getClips(track),
            isVoice(track),
          );
        }
      }
    }

    // Tracks removed via undo/redo — dispose signals and mixer channels
    for (const track of previousTracks) {
      if (!currIds.has(track.trackId)) {
        trackHook.disposeSignals(track.trackId);
        trackHook.deleteChannel(track.trackId);
      }
    }

    previousTracksRef.current = tracks;
    // Hook callbacks reference stable service singletons
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps
};

type SyncedControls = {
  effects: EffectAmounts | undefined;
  echoSync: EchoSubdivision | undefined;
  tempo: TrackTempo | undefined;
  pitchSemitones: number | undefined;
  isVoice: boolean;
  clips: Clip[] | undefined;
  volume: number | undefined;
  mute: boolean | undefined;
  solo: boolean | undefined;
};

// Reflects volume/mute/solo/effect changes that arrive via undo/redo (not a
// live slider drag or mute/solo click, which already write the signal
// directly) into the live per-track signals — otherwise an undo after
// committing a change reverts the persisted project state while the audio
// and mixer/drawer controls keep showing the pre-undo value (the #212
// regression class, extended to every persisted per-track control).
//
// Diffs each field against the *last value this hook itself saw* for that
// track, not against the live signal: the reducer's other actions
// (DELETE_TRACK/MOVE_TRACK reindexing, SET_INSTRUMENT from background
// classification) all rebuild track objects but pass unrelated fields
// through unchanged (by value for volume/mute/solo, by reference for the
// `effects` object — only SET_TRACK_EFFECT ever constructs a new one).
// Comparing against the live signal instead would re-apply the
// last-committed value on every unrelated tracks-array change — including
// while a slider drag was still live — clobbering the in-progress drag.
export const useTrackControlsSync = (tracks: Track[]) => {
  const trackHook = useTrackService();
  const lastSyncedRef = useRef(new Map<TrackId, SyncedControls>());

  useEffect(() => {
    for (const track of tracks) {
      const current: SyncedControls = {
        effects: track.effects,
        echoSync: track.echoSync,
        tempo: track.tempo,
        pitchSemitones: track.pitchSemitones,
        isVoice: isVoice(track),
        clips: track.clips,
        volume: track.volume,
        mute: track.mute,
        solo: track.solo,
      };
      const last = lastSyncedRef.current.get(track.trackId);
      lastSyncedRef.current.set(track.trackId, current);

      const signals = trackHook.getSignals(track.trackId);
      if (!signals) continue;

      if (current.effects !== undefined && current.effects !== last?.effects) {
        for (const effectId of EFFECT_ORDER) {
          signals.effects[effectId].value = current.effects[effectId];
        }
      }
      // Tempo is in this diff, not just the subdivision: the delay time is
      // derived from the current estimate, so a re-estimate (an effects
      // refresh, a re-record) has to move the live echo with it — otherwise
      // the audio keeps the old delay while the drawer's badge shows the new
      // BPM (spec 007 open question 3, #560).
      if (
        current.echoSync !== last?.echoSync ||
        current.tempo !== last?.tempo
      ) {
        signals.echoSync.value = resolveEchoSync(
          current.echoSync,
          current.tempo,
        );
      }
      if (current.isVoice !== last?.isVoice) {
        trackHook.setVoice(track.trackId, current.isVoice);
      }
      if (current.pitchSemitones !== last?.pitchSemitones) {
        trackHook.setPitch(
          track.trackId,
          current.pitchSemitones ?? ORIGINAL_PITCH,
        );
      }
      if (current.clips !== last?.clips) {
        trackHook.setClips(track.trackId, getClips(track));
      }
      if (current.volume !== undefined && current.volume !== last?.volume) {
        signals.volume.value = current.volume;
      }
      if (current.mute !== undefined && current.mute !== last?.mute) {
        signals.mute.value = current.mute;
      }
      if (current.solo !== undefined && current.solo !== last?.solo) {
        signals.solo.value = current.solo;
      }
    }
    // Hook callbacks reference stable service singletons
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps
};

/** The sound follows the project: when it opens, and after an edit or undo. */
export const useMixEffectsSync = (
  mixEffects: EffectAmounts = DEFAULT_EFFECT_AMOUNTS,
) => {
  const trackHook = useTrackService();
  useEffect(() => {
    trackHook.setMixEffects(mixEffects);
    // Hook callbacks reference stable service singletons
  }, [mixEffects]); // eslint-disable-line react-hooks/exhaustive-deps
};

/** Likewise for the fades. How they end depends on where the sound does. */
export const useCurvesSync = (tracks: Track[], mixCurves?: Curves) => {
  const trackHook = useTrackService();
  const lastRef = useRef(new Map<TrackId, Track>());
  useEffect(() => {
    const last = lastRef.current;
    for (const track of tracks) {
      const before = last.get(track.trackId);
      const isSame =
        before?.curves === track.curves &&
        before?.clips === track.clips &&
        before?.duration === track.duration;
      if (before && isSame) continue;
      trackHook.setCurves(track.trackId, getTrackCurvePoints(track));
    }
    lastRef.current = new Map(tracks.map((track) => [track.trackId, track]));
    // Hook callbacks reference stable service singletons
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps

  const songEnd = getSongEnd(tracks);
  useEffect(() => {
    trackHook.setMixCurve(getCurvePoints(mixCurves?.volume ?? [], songEnd));
    // Hook callbacks reference stable service singletons
  }, [mixCurves, songEnd]); // eslint-disable-line react-hooks/exhaustive-deps
};

const PITCH_LOADING_KEY = 'pitch-loading';

// Says when a track that was loaded shifted, or parts of it that were changed, are
// not to be heard yet, and when that failed. A change made in the drawer shows its progress there.
export const usePitchMessages = (tracks: Track[]) => {
  const trackHook = useTrackService();
  const message = useMessage();

  const isLoading = tracks.some(
    ({ trackId }) =>
      trackHook.getPitchState(trackId)?.sound === null ||
      trackHook.getPiecesState(trackId)?.isIncomplete,
  );
  useEffect(() => {
    if (!isLoading) return;
    message('Preparing the sound', { type: 'loading', key: PITCH_LOADING_KEY });
    // Also when the page closes: a loading message stays until then.
    return () => dismissMessage(PITCH_LOADING_KEY);
  }, [isLoading, message]);

  useFailureMessages(
    tracks,
    ({ trackId }) => trackHook.getPitchState(trackId)?.status === 'failed',
    'pitch',
    (name) => `Could not shift ${name}. It plays at its original pitch.`,
  );
  useFailureMessages(
    tracks,
    ({ trackId }) => trackHook.getPiecesState(trackId)?.status === 'failed',
    'notes',
    (name) => `Could not change a part of ${name}. It plays as recorded.`,
  );
};

function useFailureMessages(
  tracks: Track[],
  hasFailed: (track: Track) => boolean,
  key: string,
  describe: (fileName: string) => string,
): void {
  const message = useMessage();
  const reportedRef = useRef(new Set<TrackId>());
  const failedIds = tracks
    .filter(hasFailed)
    .map(({ trackId }) => trackId)
    .join();
  useEffect(() => {
    const reported = reportedRef.current;
    const failed = new Set(failedIds.split(',').filter(Boolean));
    for (const { trackId, fileName } of tracks) {
      if (!failed.has(trackId) || reported.has(trackId)) continue;
      message(describe(fileName), { type: 'error', key: `${key}-${trackId}` });
    }
    reportedRef.current = failed;
    // Only a new failure is news, not another change of the tracks.
  }, [failedIds]); // eslint-disable-line react-hooks/exhaustive-deps
}

function toStoredProject(state: ProjectState): StoredProject {
  const now = Date.now();
  return {
    id: state.id,
    title: state.title,
    tracks: state.tracks,
    mixEffects: state.mixEffects,
    mixCurves: state.mixCurves,
    nextColorId: state.nextColorId,
    nextIndex: state.nextIndex,
    createdAt: now,
    updatedAt: now,
  };
}

function fromStoredProject(stored: StoredProject): ProjectState {
  return {
    id: stored.id,
    title: stored.title,
    tracks: stored.tracks,
    mixEffects: stored.mixEffects,
    mixCurves: stored.mixCurves,
    nextColorId: stored.nextColorId,
    nextIndex: stored.nextIndex,
  };
}

type LoadedProject = {
  /** `null` until it is loaded. */
  project: ProjectState | null;
  /** Whether the storage of the browser could not be read. */
  hasFailed: boolean;
};

const NOT_LOADED: LoadedProject = { project: null, hasFailed: false };

export const useLoadProject = (id: string): LoadedProject => {
  const [loaded, setLoaded] = useState(NOT_LOADED);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const stored = await loadProject(id);
        if (cancelled) return;
        if (stored) {
          setLoaded({ project: fromStoredProject(stored), hasFailed: false });
          return;
        }
      } catch (error) {
        console.warn('[storage] Could not read the project', error);
        if (!cancelled) setLoaded({ project: null, hasFailed: true });
        return;
      }
      const project = createInitialState(id);
      saveProject(toStoredProject(project)).catch((error) =>
        // The user hears of it with the first change, from useAutoSave.
        console.warn('[storage] Could not save the new project', error),
      );
      setLoaded({ project, hasFailed: false });
    };
    load();

    return () => {
      cancelled = true;
    };
  }, [id]);

  return loaded;
};

// Saves every change at once. A project is a small record, and changes arrive
// one by one (a slider's when it is released), so there is nothing to wait for.
export const useAutoSave = (state: ProjectState) => {
  const message = useMessage();
  const hasFailedRef = useRef(false);
  const createdAtRef = useRef<Promise<number | undefined>>(undefined);

  // Later saves keep the date of the first
  useEffect(() => {
    createdAtRef.current = loadProject(state.id).then(
      (stored) => stored?.createdAt,
    );
    // Only run on mount
  }, [state.id]);

  // Skip the initial render — useLoadProject already saves new projects
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const save = async () => {
      const stored = toStoredProject(state);
      const createdAt = await createdAtRef.current;
      await saveProject({
        ...stored,
        createdAt: createdAt ?? stored.createdAt,
      });
    };
    const key = `project-${state.id}`;
    save()
      .then(() => {
        if (!hasFailedRef.current) return;
        hasFailedRef.current = false;
        message('Your changes are saved again', { type: 'success', key });
      })
      .catch((error) => {
        console.warn('[storage] Could not save the project', error);
        // Once, not with every change: the user may have closed it.
        if (hasFailedRef.current) return;
        hasFailedRef.current = true;
        message(
          `Your changes are not saved. ${describeStorageFailure(error)}`,
          { type: 'warning', key, isLasting: true },
        );
      });
  }, [state, message]);
};

/**
 * The browser decodes on another thread. Each track that it is working on needs
 * more memory, for as long as that takes, so not all of them go at once.
 */
const RESTORED_AT_ONCE = 3;

export const useRestoreAudio = (
  tracks: Track[],
  dispatch: React.Dispatch<ReportedAction>,
) => {
  const trackHook = useTrackService();
  const audioService = useAudioService();
  const message = useMessage();
  const [isRestoring, setIsRestoring] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const load = async (track: Track) => {
        try {
          return await loadAudioData(track.trackId);
        } catch (error) {
          console.warn('[storage] Could not read the audio of a track', error);
          if (!cancelled) {
            message(`The sound of ${track.fileName} could not be read`, {
              type: 'error',
              key: `restore-${track.trackId}`,
            });
          }
          return null;
        }
      };
      const restoreTrack = async (track: Track) => {
        if (cancelled) return;
        const audioData = await load(track);
        if (cancelled || !audioData) return;
        // Before restoreTrack: restoring fires AudioService's onTrackCreated
        // hook, and only an already-hydrated entry makes classify() skip a
        // full re-run of a label this project already knows.
        if (track.instrument) {
          audioService.classificationService.hydrate(
            track.trackId,
            track.instrument,
          );
        }
        try {
          const { initialVolume, duration } = await trackHook.restoreTrack(
            track.trackId,
            audioData,
            track.startTime,
            {
              effects: track.effects,
              echoSync: resolveEchoSync(track.echoSync, track.tempo),
              volume: track.volume,
              mute: track.mute,
              solo: track.solo,
              pitchSemitones: track.pitchSemitones,
              isVoice: isVoice(track),
              clips: getClips(track),
            },
          );
          if (track.duration === undefined) {
            dispatch([
              SET_TRACK_DURATION,
              { trackId: track.trackId, duration },
            ]);
          }
          if (track.volume === undefined) {
            dispatch([
              SET_INITIAL_VOLUME,
              { trackId: track.trackId, volume: initialVolume },
            ]);
          }
        } catch (error) {
          // Leaving the project fails it as well, which is no news.
          if (cancelled) return;
          // Its sound stays stored: another browser may know the format.
          console.warn('[project] Could not decode a track', error);
          message(`This browser cannot play ${track.fileName}`, {
            type: 'error',
            key: `restore-${track.trackId}`,
          });
        }
      };
      await runInLanes(tracks, RESTORED_AT_ONCE, restoreTrack);

      if (!cancelled) {
        setIsRestoring(false);
      }
    };

    if (tracks.length === 0) {
      setIsRestoring(false);
    } else {
      restore();
    }

    return () => {
      cancelled = true;
    };
    // Runs once on mount with the initial tracks from the stored project
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return isRestoring;
};

// Deletes what a track owns when it leaves the project, most commonly because
// its upload was undone, and puts it back when that is undone in turn. The
// history ends with the page, so what was deleted need not be kept for longer.
export const useStoredTrackData = (tracks: Track[]) => {
  const { trackAnalysis, transcriptionService } = useAudioService();
  const message = useMessage();
  const previousIdsRef = useRef(new Set(tracks.map((t) => t.trackId)));
  const deletedRef = useRef(new Map<TrackId, TrackData>());
  // One after the other: a redo has to wait for what the undo reads.
  const lastJobRef = useRef(Promise.resolve());

  useEffect(() => {
    const deleted = deletedRef.current;
    const enqueue = (job: () => Promise<void>) => {
      lastJobRef.current = lastJobRef.current.then(job).catch((error) => {
        console.warn('[storage] Could not update the data of a track', error);
      });
    };
    const previousIds = previousIdsRef.current;
    const currentIds = new Set(tracks.map((t) => t.trackId));
    previousIdsRef.current = currentIds;

    for (const trackId of previousIds) {
      if (currentIds.has(trackId)) continue;
      enqueue(async () => {
        const rows = await deleteTrackData(trackId);
        // What an earlier redo could not write back is still held here.
        const held = deleted.get(trackId) ?? [];
        deleted.set(trackId, new Map([...held, ...rows]));
      });
      // Both also tell work that is still going on not to write its result.
      transcriptionService.removeTranscription(trackId);
      trackAnalysis.invalidate(trackId);
    }
    for (const { trackId, fileName } of tracks) {
      if (previousIds.has(trackId)) continue;
      enqueue(async () => {
        const data = deleted.get(trackId);
        if (!data) return;
        try {
          await restoreTrackData(data);
          deleted.delete(trackId);
        } catch (error) {
          console.warn('[storage] Could not write a track back', error);
          message(
            `${fileName} is not saved. ${describeStorageFailure(error)}`,
            { type: 'warning', key: `redo-${trackId}`, isLasting: true },
          );
        }
      });
    }
    // Hook callbacks reference stable service singletons
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps
};

// Fires when the project page closes: unmounting `ProjectPageContent`, keyed
// by project id, for Home or for another project. The services outlive the
// page, so without this the project's tracks keep playing along with the next
// project, a take goes on, and the analyses stay in memory (mawimbi#540). Opening a project
// loads both again.
export const useProjectTeardown = () => {
  const audioService = useAudioService();

  useEffect(() => {
    return () => {
      audioService.recordingService.discardRecording();
      audioService.playbackService.rewind();
      audioService.trackService.reset();
      audioService.trackAnalysis.invalidateAll();
      audioService.transcriptionService.reset();
    };
    // Hook callbacks reference stable service singletons
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
};

// Lets e2e tests edit without the screen; see global.d.ts for scope.
export const useProjectBridge = (
  history: ProjectHistory,
  exportMix: () => Promise<void>,
) => {
  useEffect(() => {
    if (!import.meta.env.DEV || !window.__mawimbi) return;
    const { getState, edit, undo, redo } = history;
    window.__mawimbi.project = { getState, edit, undo, redo, exportMix };
    return () => {
      if (window.__mawimbi) delete window.__mawimbi.project;
    };
  }, [history, exportMix]);
};

export const useFullscreen = () => {
  const fullScreenHandle = useFullScreenHandle();

  const toggleFullscreen = useCallback(
    (state?: boolean) => {
      const activateFullscreen = state ?? !fullScreenHandle.active;
      if (activateFullscreen) {
        fullScreenHandle.enter();
      } else {
        fullScreenHandle.exit();
      }
    },
    [fullScreenHandle],
  );

  return [fullScreenHandle, toggleFullscreen] as [
    FullScreenHandle,
    (state?: boolean) => void,
  ];
};
