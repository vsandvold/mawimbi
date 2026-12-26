import { useCallback, useEffect, useRef } from 'react';
import { usePlaybackService } from '../../playback/usePlaybackService';
import { useRecordingService } from '../../recording/useRecordingService';
import useDebounced from '../../../shared/hooks/useDebounced';
import {
  isGestureInProgress,
  nextScrubState,
  type ScrubState,
} from './scrubGesture';

const SCROLL_DEBOUNCE_MS = 200;

type PointerPosition = { x: number; y: number };

/**
 * How one view lays time out along its native scroller. The runway runs
 * bottom to top (`useScrubberScroll`), String mode left to right
 * (`horizontalScroller`). Everything else about scrubbing is shared.
 */
export type TimelineScroller = {
  /** Puts `time` at the present. */
  moveTo: (time: number, pixelsPerSecond: number) => void;
  /** The time at the present, or null while nothing is mounted. */
  readTime: (pixelsPerSecond: number) => number | null;
  isAtEnd: () => boolean;
  /** Runs on every `scroll` event, whoever caused it. */
  handleScroll?: () => void;
  /** Applies a wheel tick the browser does not turn into a scroll itself. */
  handleWheel?: (e: React.WheelEvent) => void;
  /**
   * Calls back once every scroll so far has been reported, and returns how to
   * call that off. Without it, a pause between scrolls is taken for their end.
   */
  afterScrolls?: (callback: () => void) => () => void;
  /** Whether the position is one that `moveTo` did not put there. */
  isMovedByUser?: () => boolean;
};

type UseTimelineScrollOptions = {
  /** Must keep its identity between renders. */
  scroller: TimelineScroller;
  pixelsPerSecond: number;
  isPinchingRef: React.RefObject<boolean>;
  isTrackCyclingRef: React.RefObject<boolean>;
  /** Called for every frame of playback with the engine's time. */
  onPlaybackFrame?: (time: number) => void;
  /** Called when the view is put somewhere without playing. Must be stable. */
  onRest?: () => void;
};

/**
 * Keeps a native scroller and the transport in step, and runs the playback
 * loop. When the user scrolls, playback pauses, and resumes after a debounced
 * seek (spec 002).
 */
export function useTimelineScroll({
  scroller,
  pixelsPerSecond,
  isPinchingRef,
  isTrackCyclingRef,
  onPlaybackFrame,
  onRest,
}: UseTimelineScrollOptions) {
  const playback = usePlaybackService();
  const recording = useRecordingService();
  const playing = playback.isPlaying;
  const playbackState = playback.playbackState;

  const scrubStateRef = useRef<ScrubState>('idle');
  // Non-null while a scrub-triggered auto-resume is armed, holding the
  // PlaybackService command epoch at arm time (issue #475) — null doubles as
  // "not armed" and "the epoch to compare against when the debounced seek
  // commits", so the two states can't drift apart the way two separate refs
  // could.
  const armedResumeEpochRef = useRef<number | null>(null);
  const pointerDownPosRef = useRef<PointerPosition | null>(null);
  const activePointerCountRef = useRef(0);
  const touchOriginRef = useRef<PointerPosition | null>(null);

  const setScrollPosition = useCallback(
    (time: number) => scroller.moveTo(time, pixelsPerSecond),
    [pixelsPerSecond, scroller],
  );

  // Animation loop: runs during playback, reads from audio engine, updates DOM directly
  useEffect(() => {
    if (!playing) return;

    let rafId = 0;

    const animate = () => {
      if (armedResumeEpochRef.current === null) {
        const time = playback.getEngineTime();

        // During count-in the transport plays lead-in audio but the
        // timeline stays frozen at the recording position.  Once the
        // count-in ends, scroll and transportTime resume updating.
        if (!recording.isCountingIn) {
          playback.setTransportTime(time);
          setScrollPosition(time);
        }

        // Captured from the render that (re)started this effect, not read
        // live: a caller that needs fresh values reads them itself.
        onPlaybackFrame?.(time);

        // Skip end-of-scroll detection while recording — the recording
        // spectrogram grows its container height progressively, so scrollHeight
        // can momentarily equal clientHeight before new content is laid out.
        // Stopping playback here would freeze transportTime updates and halt
        // the live spectrogram scroll.
        // This is a safety net for the primary end-of-timeline detection
        // above (setTransportTime's isAtEndOfTimeline check): if that
        // already stopped playback this frame, isPlaying is false here and
        // this block is skipped. If it hasn't (a rare rounding disagreement
        // between the scroll-position and transport-time math), route
        // through the same setTransportTime path so both mechanisms agree
        // on "stop at end, preserving position" — not rewind()'s
        // reset-to-0, which would contradict it (spec 002, Open questions).
        if (!recording.isActivelyRecording && playback.isPlaying) {
          if (scroller.isAtEnd()) {
            playback.setTransportTime(playback.totalTime);
            if (playback.isPlaying) {
              // isAtEndOfTimeline requires totalTime > 0 (PlaybackService),
              // so the call above is a no-op when totalTime just dropped to
              // 0 (e.g. the last track was removed mid-playback). Stop
              // directly so this loop doesn't die mid-"playing" — the old
              // rewind()-based fallback stopped unconditionally here.
              playback.pause();
            }
            return;
          }
        }
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(rafId);
    // Hook objects reference stable service singletons via getters
  }, [playing, setScrollPosition]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync scroll position to transportTime when not playing (e.g. after rewind).
  // Depends on playbackState (not just isPlaying) so the effect fires on
  // paused→stopped transitions — e.g. when rewind is pressed while paused.
  useEffect(() => {
    if (!playing) {
      setScrollPosition(playback.transportTime);
      onRest?.();
    }
    // Hook objects reference stable service singletons via getters
  }, [playbackState, setScrollPosition]); // eslint-disable-line react-hooks/exhaustive-deps

  // Always clears the gesture state and the armed-resume epoch, even if the
  // seek/resume below is skipped — otherwise a debounce that commits while
  // actively recording (C9: scroll-to-seek is disabled during active
  // recording) would leave scrubStateRef/armedResumeEpochRef stuck armed
  // with no further scroll event ever scheduled to retry them.
  //
  // The resume-cancellation check (armedResumeEpochRef) is read here, before
  // this function's own seekTo() call below bumps the epoch again —
  // comparing against a post-seek epoch would need a "+1" to account for
  // that self-inflicted bump, and would misfire if seekTo is skipped
  // (no scroller mounted). Reading pre-seek instead means "no explicit command fired
  // between arming and now" is a plain equality check either way (issue
  // #475: PlaybackService's command epoch cancels an armed auto-resume if
  // an explicit command — e.g. spacebar pause during the debounce window —
  // intervenes before it fires).
  const setTransportTimeFromScroll = () => {
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'seekCommitted',
    });
    const armedResumeEpoch = armedResumeEpochRef.current;
    armedResumeEpochRef.current = null;

    if (recording.isActivelyRecording) return;

    const noInterveningCommand =
      armedResumeEpoch !== null && playback.commandEpoch === armedResumeEpoch;

    const time = scroller.readTime(pixelsPerSecond);
    if (time !== null) {
      playback.seekTo(time);
    }
    if (noInterveningCommand) {
      playback.play();
    }
  };

  const callOffCommitRef = useRef<(() => void) | undefined>(undefined);
  const commitAfterScrolls = () => {
    if (scroller.afterScrolls) {
      callOffCommitRef.current = scroller.afterScrolls(
        setTransportTimeFromScroll,
      );
    } else {
      setTransportTimeFromScroll();
    }
  };
  const debouncedCommit = useDebounced(commitAfterScrolls, {
    timeoutMs: SCROLL_DEBOUNCE_MS,
  });
  const debouncedSetTransportTime = () => {
    callOffCommitRef.current?.();
    debouncedCommit();
  };
  const cancelCommit = () => {
    callOffCommitRef.current?.();
    debouncedCommit.cancel();
  };
  useEffect(() => () => callOffCommitRef.current?.(), []);

  const pauseForUserScroll = () => {
    if (playing && armedResumeEpochRef.current === null) {
      playback.pause();
      // Snapshot after pause() so its own epoch bump (the arming action, not
      // an "intervening" command) doesn't itself cancel the resume.
      armedResumeEpochRef.current = playback.commandEpoch;
    }
  };

  // A second finger joining mid-drag (rather than both fingers landing
  // together, the case the pointer-count gate below already excludes) can
  // turn an already-armed single-finger gesture into a pinch. Undoes
  // whatever that gesture had already done — cancels the scheduled debounced
  // seek and, if it had paused playback via pauseForUserScroll, resumes it —
  // rather than letting a pinch ride to an unwanted seek/resume (G5: pinch
  // never scrubs, spec 002 "Bug analysis" mechanism 5). A no-op if the
  // gesture was still idle (the common case: both fingers land together and
  // never individually cross the movement threshold).
  const cancelGestureForPinch = () => {
    const wasActive = scrubStateRef.current !== 'idle';
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'pinchStarted',
    });
    if (!wasActive) return;

    cancelCommit();
    const armedResumeEpoch = armedResumeEpochRef.current;
    armedResumeEpochRef.current = null;
    if (armedResumeEpoch !== null) {
      playback.play();
    }
  };

  // A gesture is entered only from real input events (below), never
  // inferred from `scroll` events — see scrubGesture.ts. Pointer position is
  // tracked so a subsequent pointermove can measure cumulative movement
  // against it (G4: a resting finger never scrubs). A second pointer
  // joining (e.g. a pinch's first two touches) clears the origin: pinch is
  // multi-touch, never a single-finger scrub, so it must never reach the
  // movement-threshold check below (G5).
  const handlePointerDown = (e: React.PointerEvent) => {
    activePointerCountRef.current += 1;
    pointerDownPosRef.current =
      activePointerCountRef.current === 1
        ? { x: e.clientX, y: e.clientY }
        : null;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    // Checked first, ahead of the scrubStateRef/pointer-count gates below:
    // a pinch can start mid-drag (a resting single finger already dragged
    // past the threshold before a second finger joins), in which case the
    // gesture is already active and those gates would otherwise never see
    // it again — cancelGestureForPinch aborts it instead (G5).
    if (isPinchingRef.current) {
      cancelGestureForPinch();
      return;
    }
    // A track-cycle gesture (spec 004, milestone 3) has already
    // claimed this pointer sequence — stand down entirely rather than also
    // entering a scrub for the same movement (useTrackCycleGesture
    // locks axis on the same threshold this hook uses).
    if (isTrackCyclingRef.current) return;
    // Once a gesture is active, further movement no longer changes the
    // outcome (see scrubGesture.ts's pointerMove case) — skip the distance
    // calculation for the remainder of the drag, not just its result.
    if (scrubStateRef.current !== 'idle') return;
    if (activePointerCountRef.current !== 1) return;
    const origin = pointerDownPosRef.current;
    if (!origin || recording.isActivelyRecording) return;

    const distancePx = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'pointerMove',
      distancePx,
    });
    if (scrubStateRef.current !== 'idle') {
      pauseForUserScroll();
    }
  };

  // Pointer released, cancelled, or lost capture — every route a native
  // touch scroll can end through (mawimbi#472's stutter loop traced to
  // PhantomScroller only handling pointerup, leaving a stuck pointer-down
  // flag when the browser took over the gesture and fired pointercancel
  // instead). The gesture may still be settling (momentum scroll events
  // extending the debounce), so this only ends the *pointer*, not the
  // gesture — pendingSeek is exited by the debounced seek committing.
  //
  // A real gesture always schedules that commit itself, rather than
  // depending on a `scroll` event to schedule it: on a fast flick the
  // pointer can release before the browser has dispatched even one native
  // scroll event, and recording can start mid-gesture and make handleScroll
  // stop scheduling (see setTransportTimeFromScroll) — either way, with
  // nothing scheduled, scrubStateRef would stay stuck at 'pendingSeek'
  // forever, permanently blocking the geometry-resync guard.
  const handlePointerEnd = () => {
    activePointerCountRef.current = Math.max(
      0,
      activePointerCountRef.current - 1,
    );
    pointerDownPosRef.current = null;
    const wasActive = scrubStateRef.current === 'gestureActive';
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'pointerEnd',
    });
    if (wasActive) {
      debouncedSetTransportTime();
    }
  };

  // The browser takes the pointer away as soon as it scrolls, so the pointer
  // events above see only the start of a drag. A finger that rests longer than
  // the debounce commits the seek, and moving on is then a new gesture that
  // only touch events can tell. It has to pass the same threshold.
  const handleTouchMove = (e: React.TouchEvent) => {
    const isPointerTaken = activePointerCountRef.current === 0;
    if (!isPointerTaken || e.touches.length !== 1) return;
    if (recording.isActivelyRecording) return;
    const { clientX: x, clientY: y } = e.touches[0];
    const origin = touchOriginRef.current;
    if (!origin || scrubStateRef.current !== 'idle') {
      touchOriginRef.current = { x, y };
      return;
    }
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'pointerMove',
      distancePx: Math.hypot(x - origin.x, y - origin.y),
    });
    if (scrubStateRef.current !== 'idle') {
      pauseForUserScroll();
      debouncedSetTransportTime();
    }
  };

  const handleTouchEnd = () => {
    touchOriginRef.current = null;
    const wasActive = scrubStateRef.current === 'gestureActive';
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'pointerEnd',
    });
    if (wasActive) debouncedSetTransportTime();
  };

  const handleWheel = (e: React.WheelEvent) => {
    // Ctrl/Meta+wheel is zoom, not scroll
    if (e.ctrlKey || e.metaKey) return;
    if (recording.isActivelyRecording) return;
    scrubStateRef.current = nextScrubState(scrubStateRef.current, {
      type: 'wheel',
    });
    pauseForUserScroll();
    scroller.handleWheel?.(e);
    debouncedSetTransportTime();
  };

  // `scroll` events never drive a gesture transition themselves (that's the
  // fix: the loop's own scrollTop writes reach this handler too, and
  // inferring intent from them is exactly what misclassified them as user
  // scrubs). They only sync visuals, and — while a gesture is already
  // active or settling — extend the seek debounce, which is what keeps
  // touch momentum seeking working after the finger lifts. Recording is not
  // checked here: setTransportTimeFromScroll already skips the seek/resume
  // side effects while actively recording, and gating scheduling here too
  // risks a debounce that never gets re-armed once recording ends.
  const handleScroll = () => {
    scroller.handleScroll?.();

    // Momentum can go on after its seek, if the device was too busy to report
    // it in time. While playing, the loop has moved the timeline on already.
    if (!playing && scroller.isMovedByUser?.()) {
      scrubStateRef.current = nextScrubState(scrubStateRef.current, {
        type: 'lateMomentum',
      });
    }

    if (!isGestureInProgress(scrubStateRef.current)) return;
    debouncedSetTransportTime();
  };

  const syncScrollToTime = useCallback(
    (time: number) => {
      setScrollPosition(time);
      onRest?.();
    },
    [setScrollPosition, onRest],
  );

  // True from a user-initiated gesture until its debounced seek commits
  // (gestureActive or pendingSeek — see scrubGesture.ts). Geometry-change
  // resyncs must not fire in this window: they would snap scrollTop back to
  // the stale pre-scrub transport time, yanking the timeline out from under
  // an active drag (e.g. when the drag itself collapses the mobile address
  // bar and resizes the viewport). Skipping is safe — the pending seek
  // re-derives the time from the final scroll position against the
  // then-current mapping.
  //
  // Deliberately does NOT also check isTrackCyclingRef: that ref stays true
  // from a horizontal cycle gesture's release until the *next* pointerdown
  // (so the trailing synthetic click is still suppressed — see
  // useTrackCycleGesture.ts), an unbounded window with no relationship to
  // "is a geometry resync unsafe right now". Folding it in here used to
  // starve this effect's resync for as long as that window lasted — e.g. a
  // drawer opened via a toolbar button (not a phantom touch) after a
  // completed swipe would resolve new geometry but never re-sync scroll to
  // it. Click suppression is a Scrubber.tsx-only concern; it checks
  // isTrackCyclingRef directly there instead.
  const isUserScrubbing = useCallback(
    () => isGestureInProgress(scrubStateRef.current),
    [],
  );

  return {
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
    handleTouchMove,
    handleTouchEnd,
    handleWheel,
    handleScroll,
    isUserScrubbing,
    syncScrollToTime,
  };
}
