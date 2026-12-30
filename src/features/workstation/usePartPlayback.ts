import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Span } from '../arrange/arrangeParts';
import { getBeatAt, getBeatPosition } from '../arrange/songBeats';
import { usePlaybackService } from '../playback/usePlaybackService';
import { registerPartPlayer } from '../selection/partPlayer';
import { useLoopMode } from '../selection/useLoopMode';
import { useAudition } from './useAudition';

/** Shorter, a loop is a buzz. */
const MIN_LOOP_S = 0.25;
/** Of a beat. What lasts this much longer still ends with it. */
const LATE_SHARE = 0.25;

/** What plays of the selection: once, with `audition`, or again and again. */
export function useListening(onGoTo: (time: number) => void) {
  const audition = useAudition(onGoTo);
  const [isLooping, setIsLooping] = useState(false);
  return { ...audition, isLooping, setIsLooping };
}

type PartPlaybackOptions = {
  listening: ReturnType<typeof useListening>;
  /** What is selected, or `null` if there is nothing to play. */
  span: Span | null;
  /** What repeats, if it is not just that. */
  loop?: Span | null;
  /** All of a track or of the mix. Play goes on in it from the beam. */
  isWhole: boolean;
  /** Where the beam rests afterwards. */
  rest: number;
  /** Keeps it selected while the beam moves, or while it rests at `time`. */
  onKeep: (time: number) => void;
  onGoTo: (time: number) => void;
};

/**
 * What Play does while Edit or Effects is open. It plays the selected part from
 * its start, and stops at its end. With the loop on, whatever is selected
 * repeats for as long as the song plays, however it was started.
 */
export function usePartPlayback({
  listening,
  span,
  loop = span,
  isWhole,
  rest,
  onKeep,
  onGoTo,
}: PartPlaybackOptions): void {
  const playback = usePlaybackService();
  const { isLoopOn } = useLoopMode();
  const { isAuditioning, isLooping, audition, release, setIsLooping } =
    listening;
  const canPlay = span !== null;
  const shouldLoop =
    isLoopOn && canPlay && playback.isPlaying && !isAuditioning;

  const playOnce = (from: number | null) => {
    if (!span) return;
    onKeep(rest);
    audition({
      aloneTrackId: null,
      from,
      to: span.end,
      landing: rest,
      onClose: 'stay',
    });
  };

  const play = () => {
    if (!span) return false;
    // Where all of it is in view, the beam is at its end.
    const isOver = playback.transportTime >= span.end;
    if (isWhole && !isLoopOn && !isOver) return false;
    if (!isLoopOn && !isWhole) {
      playOnce(span.start);
      return true;
    }
    const time = playback.transportTime;
    const isInside = time >= span.start && time < rest;
    const from = isWhole && isInside ? time : span.start;
    onGoTo(from);
    onKeep(from);
    playback.play();
    return true;
  };

  const wasLoopOnRef = useRef(isLoopOn);
  useLayoutEffect(() => {
    const isSwitched = wasLoopOnRef.current !== isLoopOn;
    wasLoopOnRef.current = isLoopOn;
    if (isSwitched && isLoopOn && isAuditioning && canPlay) {
      release();
      onKeep(rest);
      setIsLooping(true);
      return;
    }
    if (shouldLoop === isLooping) return;
    if (shouldLoop) onKeep(rest);
    setIsLooping(shouldLoop);
    const isLastTime = isSwitched && !isLoopOn && playback.isPlaying;
    if (isLastTime && !isWhole) playOnce(null);
    // Only what decides about the loop may trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoopOn, shouldLoop, isLooping]);

  const { start, end } = loop ?? { start: 0, end: 0 };
  useEffect(() => {
    if (!isLooping || !shouldLoop) {
      playback.setLoop(null);
      return;
    }
    const length = Math.max(MIN_LOOP_S, end - start);
    playback.setLoop({
      start,
      end: Math.min(start + length, playback.totalTime),
    });
    // The hook's object stands for a service that stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLooping, shouldLoop, start, end]);
  // The song plays on when the drawer closes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => playback.setLoop(null), []);

  /**
   * Between two parts that overlap, the beam could mean the other one. If the
   * song just plays, the beam decides: what is selected then is ahead of what
   * is heard, and may not have begun yet.
   */
  const handlePause = () => {
    if (isAuditioning || isLooping) onKeep(playback.transportTime);
  };

  const latestRef = useRef({ play, handlePause });
  latestRef.current = { play, handlePause };
  useLayoutEffect(
    () =>
      registerPartPlayer({
        play: () => latestRef.current.play(),
        onPause: () => latestRef.current.handlePause(),
      }),

    [],
  );
}

/**
 * Whole beats, so that the part comes again in time. A phrase or a section
 * takes the pause after it along, up to a whole bar or to where the `next` one
 * begins.
 */
export function getLoopOnBeat(
  { start, end }: Span,
  beats: readonly number[],
  unit: number,
  next: number | null,
): Span {
  const first = getBeatPosition(beats, start);
  const count = getBeatPosition(beats, end) - first - LATE_SHARE;
  const roundUp = (to: number) => Math.max(1, Math.ceil(count / to)) * to;
  const untilNext =
    next === null ? Infinity : Math.round(getBeatPosition(beats, next) - first);
  const length = Math.max(roundUp(1), Math.min(roundUp(unit), untilNext));
  return { start, end: getBeatAt(beats, first + length) };
}
