import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAudioService } from '../../audio/useAudioService';
import { usePlaybackService } from '../../playback/usePlaybackService';
import { AnchorBeatTimes } from '../../rhythm/anchorBeatTimes';
import { useTrackService } from '../../tracks/useTrackService';
import { type Track } from '../../tracks/types';
import FrequencyVisualizer from '../../spectrogram/FrequencyVisualizer';
import { type PlayheadHandle } from './Playhead';
import { selectActiveNotes } from './sparkleSimulation';
import { type TimelineScroller, useTimelineScroll } from './useTimelineScroll';

type UseScrubberScrollOptions = {
  phantomRef: RefObject<HTMLDivElement | null>;
  offsetRef: RefObject<HTMLDivElement | null>;
  playheadRef: RefObject<PlayheadHandle | null>;
  pixelsPerSecond: number;
  isPinchingRef: RefObject<boolean>;
  isTrackCyclingRef: RefObject<boolean>;
  tracks: Track[];
};

/**
 * The runway's side of the scroll controller (`useTimelineScroll`): how time
 * maps to its scroller, and what its playhead shows on every frame.
 *
 * Scroll interactions are captured by the PhantomScroller (an invisible,
 * untransformed overlay with native scroll physics) — the only scroll
 * container in the scrubber. Its scroll position is applied to the offset
 * stage inside the tilt as a translateY, never as scrollTop: a scroll
 * container inside the tilted plane would clip the runway in pre-transform
 * space (mawimbi#459) and clamp its range short of the phantom's whenever
 * the drawer is open (mawimbi#450).
 *
 * During playback, an animation loop reads the audio engine time and
 * updates the phantom scroll position and offset transform each frame.
 */
export function useScrubberScroll({
  phantomRef,
  offsetRef,
  playheadRef,
  pixelsPerSecond,
  isPinchingRef,
  isTrackCyclingRef,
  tracks,
}: UseScrubberScrollOptions) {
  const playback = usePlaybackService();
  const trackHook = useTrackService();
  const audioService = useAudioService();
  const playing = playback.isPlaying;

  /**
   * Ensure the phantom scroller's spacer height matches the offset stage's
   * content height. This must happen synchronously before setting scrollTop
   * so the phantom has the correct scrollable range. React state updates
   * for spacer height may lag behind DOM mutations (e.g. recording
   * spectrogram growth), so we patch the spacer directly.
   */
  const syncSpacerHeight = useCallback(() => {
    const phantom = phantomRef.current;
    const offset = offsetRef.current;
    if (!phantom || !offset) return;

    const spacer = phantom.firstElementChild as HTMLElement | null;
    const contentHeight = offset.offsetHeight;
    if (spacer && spacer.offsetHeight !== contentHeight) {
      spacer.style.height = `${contentHeight}px`;
    }
  }, [phantomRef, offsetRef]);

  /** Apply the phantom's scroll position to the offset stage's transform. */
  const syncOffset = useCallback(() => {
    const phantom = phantomRef.current;
    const offset = offsetRef.current;
    if (phantom && offset) {
      offset.style.transform = `translate3d(0, ${-phantom.scrollTop}px, 0)`;
    }
  }, [phantomRef, offsetRef]);

  const scroller = useMemo<TimelineScroller>(
    () => ({
      // Inverted scroll: the end of the timeline is at scrollTop 0.
      moveTo: (time, pixelsPerSecond) => {
        const phantom = phantomRef.current;
        if (!phantom) return;
        syncSpacerHeight();
        const maxScrollTop = phantom.scrollHeight - phantom.clientHeight;
        const scrollPosition =
          maxScrollTop - Math.trunc(time * pixelsPerSecond);
        if (phantom.scrollTop !== scrollPosition) {
          phantom.scrollTop = scrollPosition;
        }
        syncOffset();
      },
      readTime: (pixelsPerSecond) => {
        const phantom = phantomRef.current;
        if (!phantom) return null;
        const maxScrollTop = phantom.scrollHeight - phantom.clientHeight;
        return (maxScrollTop - phantom.scrollTop) / pixelsPerSecond;
      },
      isAtEnd: () =>
        phantomRef.current !== null && phantomRef.current.scrollTop <= 0,
      handleScroll: () => {
        syncSpacerHeight();
        syncOffset();
      },
    }),
    [phantomRef, syncSpacerHeight, syncOffset],
  );

  // The rhythm anchor's induced beat grid, resolved per frame for the
  // arrival pulse (spec 008 Decision 4). Refs, not state: a React state
  // update in this hook breaks the Scrubber's signal subscriptions — see
  // `anchorBeatTimes.ts` for the measurement. Reading `tracks` through a
  // ref (rather than capturing it, the way the sparkle path deliberately
  // does) means an anchor that changes mid-playback — a mute toggle, or
  // analysis landing on a track uploaded moments before pressing play —
  // takes effect on the next frame instead of the next play/pause cycle.
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const anchorBeatTimesRef = useRef(new AnchorBeatTimes());

  const visualizerRef = useRef<FrequencyVisualizer | null>(null);

  // Create/dispose the FrequencyVisualizer when playback starts/stops.
  // Connected to Tone.getDestination() so it sees the combined master output.
  // Prefers the audio-thread worklet analyser AudioService already taps at
  // the destination for loudness metering (spec 006 Decision 2) — CQT runs
  // on the audio thread instead of the main thread every frame. Falls back
  // to the main-thread LiveCQTAnalyser path automatically (FrequencyVisualizer
  // constructor) when the worklet hasn't initialized yet or is unavailable.
  useEffect(() => {
    if (!playing) return;

    // Waits for AudioService's worklet-analyser init (fire-and-forget from
    // its constructor) before deciding worklet vs. fallback — otherwise a
    // Play pressed before that init resolves would read a null analyser and
    // get stuck on the main-thread fallback for this entire play session,
    // since this effect only re-evaluates on the next playing transition
    // (mawimbi#542). The promise always resolves (init failures are caught
    // internally), so this never blocks the fallback path either.
    let cancelled = false;
    let visualizer: FrequencyVisualizer | null = null;

    audioService.workletAnalyserReady.finally(() => {
      if (cancelled) return;
      const workletAnalyser = trackHook.getWorkletAnalyser() ?? undefined;
      visualizer = new FrequencyVisualizer(audioService.getDestination(), {
        workletAnalyser,
      });
      visualizerRef.current = visualizer;
    });

    return () => {
      cancelled = true;
      visualizer?.dispose();
      visualizerRef.current = null;
    };
    // Hook objects reference stable service singletons via getters
  }, [playing, audioService]); // eslint-disable-line react-hooks/exhaustive-deps

  const readTicks = (trackId: string) =>
    audioService.spectrogramCache.getRhythm(trackId)?.ticks;

  const renderPlayhead = (time: number) => {
    const currentLoudness = trackHook.getLoudness();
    playback.setLoudness(currentLoudness);

    const frequencyData = visualizerRef.current?.getVisualizationData() ?? null;
    // `tracks` is captured from the render that (re)started the loop,
    // not read live like the signal-backed getters below — a track
    // added mid-playback won't sparkle until the next play/pause cycle.
    // Not worth restarting the rAF loop over; mute state and melody data are
    // still read live per frame.
    const activeNotes = selectActiveNotes(
      tracks.map((track) => ({
        trackId: track.trackId,
        muted: trackHook.mutedTracks.includes(track.trackId),
        startTime: track.startTime ?? 0,
        notes: audioService.spectrogramCache.getMelody(track.trackId)?.notes,
      })),
      time,
    );
    playheadRef.current?.render(
      frequencyData,
      currentLoudness,
      activeNotes,
      time,
      anchorBeatTimesRef.current.resolve(tracksRef.current, readTicks),
    );
  };

  const renderPlayheadAtRest = useCallback(
    () => playheadRef.current?.renderIdle(),
    [playheadRef],
  );

  return useTimelineScroll({
    scroller,
    pixelsPerSecond,
    isPinchingRef,
    isTrackCyclingRef,
    onPlaybackFrame: renderPlayhead,
    onRest: renderPlayheadAtRest,
  });
}

/**
 * Tracks the offset stage's content height and returns it for use as the
 * PhantomScroller spacer height.
 *
 * The offset stage's height is the Timeline content plus its
 * projection-corrected padding. The phantom scroller's spacer must match
 * this height so the phantom's scrollable range covers the whole timeline.
 */
export function useSpacerHeight(
  offsetRef: RefObject<HTMLDivElement | null>,
): number {
  const [spacerHeight, setSpacerHeight] = useState(0);

  useLayoutEffect(() => {
    const el = offsetRef.current;
    if (!el) return;

    const update = () => setSpacerHeight(el.offsetHeight);
    update();

    // MutationObserver catches DOM structure changes (tracks added/removed)
    // and attribute changes (recording spectrogram height updates via
    // inline style). ResizeObserver catches size changes (zoom).
    const observer = new MutationObserver(() => update());
    const resizeObserver = new ResizeObserver(() => update());

    observer.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    resizeObserver.observe(el);

    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
    };
  }, [offsetRef]);

  return spacerHeight;
}
