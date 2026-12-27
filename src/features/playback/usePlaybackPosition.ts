import { useCallback, useContext, useSyncExternalStore } from 'react';
import { AudioServiceContext } from '../audio/useAudioService';

/**
 * What `select` makes of the position in the song. The position changes with
 * every frame, but a component renders only when the result does, so the result
 * has to be a plain value.
 */
export function usePlaybackPosition<T extends string | number | null>(
  select: (time: number) => T,
): T {
  const { playbackService } = useContext(AudioServiceContext);
  const subscribe = useCallback(
    (onChange: () => void) =>
      playbackService.signals.transportTime.subscribe(onChange),
    [playbackService],
  );
  return useSyncExternalStore(subscribe, () =>
    select(playbackService.transportTime),
  );
}
