import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';

/** Fine enough to stop between two notes. */
const CHECK_MS = 20;

type Audition = {
  /** `null` to go on from where it is. */
  from: number | null;
  to: number;
  /** Where the beam goes back to. */
  landing: number;
  /** What becomes of it when the drawer closes. It returns by default. */
  onClose?: 'return' | 'stay';
};

/**
 * Plays a stretch of the song and returns. A play, pause or seek of the user
 * meanwhile ends it where it is.
 */
export function useAudition(onSeekTo: (time: number) => void) {
  const playback = usePlaybackService();
  const [isAuditioning, setIsAuditioning] = useState(false);
  const stopRef = useRef<((landing: 'return' | 'stay') => void) | null>(null);
  const onCloseRef = useRef<'return' | 'stay'>('return');
  const onSeekToRef = useRef(onSeekTo);
  onSeekToRef.current = onSeekTo;

  const audition = useCallback(
    ({ from, to, landing, onClose = 'return' }: Audition) => {
      stopRef.current?.('stay');
      onCloseRef.current = onClose;
      if (from !== null) {
        playback.pause();
        onSeekToRef.current(from);
        playback.play();
      }
      const epoch = playback.commandEpoch;

      const check = () => {
        const isOver = playback.getHeardTime() >= to || !playback.isPlaying;
        const isInterrupted = playback.commandEpoch !== epoch;
        if (isOver || isInterrupted) stop('return');
      };
      const timer = setInterval(check, CHECK_MS);
      const stop = (ending: 'return' | 'stay') => {
        clearInterval(timer);
        stopRef.current = null;
        setIsAuditioning(false);
        const isInterrupted = playback.commandEpoch !== epoch;
        if (ending === 'return' && !isInterrupted) {
          playback.pause();
          onSeekToRef.current(landing);
        }
      };
      stopRef.current = stop;
      setIsAuditioning(true);
    },
    // The hooks' objects stand for services that stay the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Ends it at once, and goes back. */
  const cancel = useCallback(() => stopRef.current?.('return'), []);
  /** Plays on as if nobody had asked for an end. */
  const release = useCallback(() => stopRef.current?.('stay'), []);
  useEffect(() => () => stopRef.current?.(onCloseRef.current), []);

  return { isAuditioning, audition, cancel, release };
}
