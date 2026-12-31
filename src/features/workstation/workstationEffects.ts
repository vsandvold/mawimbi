import { useEffect, useRef, useState } from 'react';
import { useAudioService } from '../audio/useAudioService';
import { useClassificationService } from '../classification/useClassificationService';
import { useVocalTracks } from '../classification/useVocalTracks';
import { usePlaybackService } from '../playback/usePlaybackService';
import { useRecordingService } from '../recording/useRecordingService';
import { planCountIn } from '../rhythm/planCountIn';
import { usePlayToggle } from '../selection/usePlayToggle';
import { useTrackService } from '../tracks/useTrackService';

import useKeypress from '../../shared/hooks/useKeypress';
import useMessage from '../../shared/message';
import { type Track } from '../tracks/types';
import {
  ADD_TRACK,
  SET_INSTRUMENT,
  SET_TRACK_TEMPO,
} from '../project/projectPageReducer';
import useProjectDispatch from '../project/useProjectDispatch';
import { useStoreTrackAudio } from '../project/useStoreTrackAudio';

const RECORDING_FILE_NAME = 'Recording';
const noop = () => {};

export const useSpacebarPlaybackToggle = () => {
  const togglePlay = usePlayToggle();
  const recording = useRecordingService();
  useKeypress(
    () => {
      // Prevent spacebar from toggling playback when the transport is
      // locked by the recording lifecycle (count-in or active recording).
      if (!recording.isTransportLocked) {
        togglePlay();
      }
    },
    { targetKey: ' ' },
  );
};

/**
 * Counts to four in the tempo of the song, on the beats of its lead-in, and
 * calls back when the recording is to start, or when there is no microphone.
 * `beats` is read when it begins.
 */
export const useCountIn = (
  isCountingIn: boolean,
  beats: readonly number[],
  onComplete: () => void,
  onFail: () => void = noop,
): number | null => {
  const playback = usePlaybackService();
  const recording = useRecordingService();
  const message = useMessage();
  const [currentBeat, setCurrentBeat] = useState<number | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    if (!isCountingIn) {
      setCurrentBeat(null);
      return;
    }

    completedRef.current = false;
    let cancelled = false;
    let playbackTimerId: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      try {
        await recording.prepareMicrophone();
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[recording] Could not open the microphone: ${reason}`);
        message('Could not use the microphone', {
          type: 'error',
          key: 'microphone',
        });
        if (!cancelled) {
          recording.disarm();
          onFail();
        }
        return;
      }

      if (cancelled) {
        recording.closeMicrophone();
        return;
      }

      // Limit lead-in playback to what is actually available before the
      // recording position.  When the transport is near the start of the
      // timeline, playing back the full duration would overshoot
      // the recording position and cause recording to begin too late.
      const recordingPosition = playback.getEngineTime();
      const counts = planCountIn(beats, recordingPosition);
      const duration = recordingPosition - counts[0];
      const availableLeadIn = Math.min(recordingPosition, duration);
      // From one start, so that late timers do not add up.
      const startedAt = performance.now();
      const waitUntil = async (seconds: number) => {
        const left = startedAt + seconds * 1000 - performance.now();
        if (left > 0) await new Promise((done) => setTimeout(done, left));
      };

      recording.startCountIn();
      // Block spacebar and show recording UI during count-in
      recording.startRecording();

      if (availableLeadIn > 0) {
        playback.setEngineTime(recordingPosition - availableLeadIn);

        const playbackDelayMs = (duration - availableLeadIn) * 1000;

        if (playbackDelayMs > 0) {
          // Delay playback so the transport arrives at the recording
          // position exactly when the count-in ends
          playbackTimerId = setTimeout(() => {
            if (!cancelled) {
              playback.play();
            }
          }, playbackDelayMs);
        } else {
          // Full lead-in available — start playback immediately
          playback.play();
        }
      }
      // When availableLeadIn is 0 (recording from position 0), playback
      // is NOT started here.  useMicrophone calls playback.play() after
      // startOverdubRecording() so the timeline's playback loop starts
      // without advancing the transport before the recording start time
      // is captured.

      for (const [i, count] of counts.entries()) {
        // The lead-in is heard a little after it is played, and so counted.
        await waitUntil(count - counts[0] + playback.getOutputDelay());
        if (cancelled) return;
        setCurrentBeat(i + 1);
      }
      await waitUntil(duration);

      if (!cancelled) {
        completedRef.current = true;
        recording.stopCountIn();
        setCurrentBeat(null);
        onComplete();
      }
    };

    run();

    return () => {
      cancelled = true;
      setCurrentBeat(null);

      if (playbackTimerId !== null) {
        clearTimeout(playbackTimerId);
      }

      if (!completedRef.current) {
        // Cancelled by user — clean up microphone and playback
        recording.closeMicrophone();
        recording.stopCountIn();
        playback.pause();
        recording.stopRecording();
      }
    };
    // Hook objects reference stable service singletons via getters
  }, [isCountingIn]); // eslint-disable-line react-hooks/exhaustive-deps

  return currentBeat;
};

// Enabling monitoring is a single known-trigger action (the drawer's
// headphone toggle), not a reactive chain, so it calls the service directly
// and shows its warnings inline (CLAUDE.md, "Workflows coordinate").
export const useToggleMonitoring = () => {
  const recording = useRecordingService();
  const message = useMessage();

  return () => {
    if (recording.isMonitoring) {
      recording.disableMonitoring();
      return;
    }

    recording.enableMonitoring();
    // Headphone detection on the web is unreliable, so warn unconditionally
    // rather than gating on device heuristics (spec 005 Decision 3).
    message('You hear yourself now. Use headphones against feedback.', {
      type: 'warning',
      key: 'monitoring-feedback',
    });
    if (recording.shouldWarnMonitoringLatency()) {
      message('You may hear yourself late on this device', {
        type: 'warning',
        key: 'monitoring-latency',
      });
    }
  };
};

export const useTotalTime = (tracks: Track[]) => {
  const playback = usePlaybackService();
  const recording = useRecordingService();
  const trackHook = useTrackService();
  useEffect(() => {
    const before = playback.totalTime;
    const totalTime = trackHook.getTotalTime(tracks);
    playback.setTotalTime(totalTime);
    // A take may go on beyond the end, but an edit must not leave the playhead
    // there, where nothing is heard or shown.
    const isShorter = totalTime < before && !recording.isTransportLocked;
    if (isShorter && playback.getEngineTime() > totalTime) {
      playback.seekTo(totalTime);
    }
    // Hook objects reference stable service singletons via getters
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps
};

export const useClassificationSync = (tracks: Track[]) => {
  const classification = useClassificationService();
  const dispatch = useProjectDispatch();
  const syncedRef = useRef(new Set<string>());

  useEffect(() => {
    for (const track of tracks) {
      if (syncedRef.current.has(track.trackId)) continue;

      // A track that already carries a label got it from the user's dropdown
      // or from a previous session — classification fills an empty field, it
      // never overrules one that is set. Without this, a restored project
      // silently reverted every manual correction the next time inference ran
      // (and a manual pick made mid-classification was overwritten seconds
      // later).
      if (track.instrument) {
        syncedRef.current.add(track.trackId);
        continue;
      }

      const state = classification.getClassificationState(track.trackId);
      if (state !== 'done') continue;

      const label = classification.getClassification(track.trackId)?.label;
      if (!label) continue;

      syncedRef.current.add(track.trackId);

      dispatch([SET_INSTRUMENT, { trackId: track.trackId, instrument: label }]);
    }
    // dispatch is stable across renders
  });
};

/** Lyrics are found as soon as a track is known to be vocal. */
export const useAutomaticLyrics = (tracks: Track[]) => {
  const { trackService, transcriptionService } = useAudioService();
  const vocalTracks = useVocalTracks(tracks);

  useEffect(() => {
    for (const { trackId } of vocalTracks) {
      // After a failure, the user decides (`Retry` in the lyrics).
      if (transcriptionService.getTranscriptionState(trackId) !== 'idle')
        continue;
      const audioBuffer = trackService.retrieveAudioBuffer(trackId);
      if (audioBuffer)
        void transcriptionService.transcribe(trackId, audioBuffer);
    }
  }, [vocalTracks, trackService, transcriptionService]);
};

// Copies each track's rhythm-analysis tempo scalars onto its track record
// (spec 007 Goal 4, #559). The analysis itself already ran — spec 008
// milestone 2's worker pass produces `{bpm, confidence}` alongside the beat
// ticks and caches it — so this only forwards the two numbers into project
// state, where they persist and are readable from any `Track` (the effects
// drawer's BPM badge today, tempo-synced Echo next).
//
// Subscription rather than `useClassificationSync`'s render-time poll:
// rhythm data lives in the analysis cache, which owns no signal, so
// nothing would re-render this hook when a worker round-trip lands. The
// initial `syncTempo()` covers data that arrived before the subscription
// (a restored project, or a re-run of this effect).
export const useTempoSync = (tracks: Track[]) => {
  const audioService = useAudioService();
  const dispatch = useProjectDispatch();

  useEffect(() => {
    const cache = audioService.trackAnalysis;

    const unsubscribes = tracks.map((track) => {
      const syncTempo = () => {
        const rhythm = cache.getRhythm(track.trackId);
        if (!rhythm) return;
        // Never dispatch a non-finite estimate: the equality guard below is
        // always false for NaN, so the write would re-enter this effect
        // through the new `tracks` array and dispatch again, without end —
        // a frozen tab rather than a wrong number. Real essentia has not
        // been observed producing one (its degenerate inputs return finite
        // values or throw), but `isConfidentTempo` already treats NaN as
        // possible, and this makes the loop unreachable rather than
        // unobserved (`/code-review` on #559).
        if (
          !Number.isFinite(rhythm.bpm) ||
          !Number.isFinite(rhythm.confidence)
        ) {
          return;
        }
        if (
          track.tempo?.bpm === rhythm.bpm &&
          track.tempo?.confidence === rhythm.confidence
        ) {
          return;
        }
        dispatch([
          SET_TRACK_TEMPO,
          {
            trackId: track.trackId,
            tempo: { bpm: rhythm.bpm, confidence: rhythm.confidence },
          },
        ]);
      };

      syncTempo();
      return cache.subscribe(track.trackId, syncTempo);
    });

    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [tracks, audioService, dispatch]);
};

export const useMicrophone = (isRecording: boolean) => {
  const playback = usePlaybackService();
  const recording = useRecordingService();
  const trackHook = useTrackService();
  const projectDispatch = useProjectDispatch();
  const message = useMessage();
  const storeTrackAudio = useStoreTrackAudio();
  const isClosedRef = useRef(false);

  useEffect(() => {
    isClosedRef.current = false;
    return () => {
      isClosedRef.current = true;
    };
  }, []);

  useEffect(() => {
    const startRecording = async () => {
      try {
        await recording.startOverdubRecording();
        // Ensure the playback state machine transitions to 'playing' so
        // the timeline's playback loop starts.  When recording from
        // position 0, useCountIn does not call play() (no lead-in), so
        // this is the first play() call.  When lead-in was available,
        // play() was already called and this is a no-op.
        playback.play();
        message('Recording started', {
          type: 'success',
          key: 'microphone',
        });
      } catch {
        message('Could not record', { type: 'error', key: 'microphone' });
      }
    };

    const stopRecording = async () => {
      if (!recording.isOverdubRecording()) {
        return;
      }
      try {
        const { audioBuffer, arrayBuffer, startTime } =
          await recording.stopOverdubRecording();
        // Left while the take was being read: it would land in the project
        // opened next.
        if (isClosedRef.current) return;
        const { trackId, initialVolume, duration } =
          trackHook.createRecordedTrack(audioBuffer, startTime);
        const storing = storeTrackAudio({
          trackId,
          name: RECORDING_FILE_NAME,
          audioData: arrayBuffer,
          // Not 'microphone', which the next recording replaces.
          messageKey: `recording-${trackId}`,
        });
        projectDispatch([
          ADD_TRACK,
          {
            trackId,
            fileName: RECORDING_FILE_NAME,
            startTime,
            duration,
            volume: initialVolume,
          },
        ]);
        recording.stopRecording();
        // Pause at current position so the user can immediately press
        // play to hear the recording in context (standard DAW behavior).
        playback.pause();
        playback.setTransportTime(playback.getEngineTime());
        if (await storing) {
          message('Recording stopped', {
            type: 'success',
            key: 'microphone',
          });
        }
      } catch (error) {
        console.warn('[recording] The take could not be kept', error);
        recording.stopRecording();
        playback.pause();
        message('Could not record', { type: 'error', key: 'microphone' });
      }
    };

    if (isRecording) {
      startRecording();
    } else {
      stopRecording();
    }
    // Hook objects reference stable service singletons via getters
  }, [isRecording]); // eslint-disable-line react-hooks/exhaustive-deps
};
