import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlaybackService } from '../playback/usePlaybackService';
import { type TrackId } from '../tracks/types';
import { useTrackService } from '../tracks/useTrackService';

/** Fine enough to stop between two notes. */
const CHECK_MS = 20;

type Audition = {
  /** The only track to be heard, or `null` for the mix. */
  aloneTrackId: TrackId | null;
  from: number;
  to: number;
  /** Where the beam goes back to. */
  landing: number;
};

/**
 * Plays a stretch of the song and returns. A play, pause or seek of the user
 * meanwhile ends it where it is.
 */
export function useAudition(onSeekTo: (time: number) => void) {
  const playback = usePlaybackService();
  const { setAlone } = useTrackService();
  const [isAuditioning, setIsAuditioning] = useState(false);
  const stopRef = useRef<((landing: 'return' | 'stay') => void) | null>(null);
  const onSeekToRef = useRef(onSeekTo);
  onSeekToRef.current = onSeekTo;

  const audition = useCallback(
    ({ aloneTrackId, from, to, landing }: Audition) => {
      stopRef.current?.('stay');
      playback.pause();
      setAlone(aloneTrackId);
      onSeekToRef.current(from);
      playback.play();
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
        setAlone(null);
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
  useEffect(() => cancel, [cancel]);

  return { isAuditioning, audition, cancel };
}
